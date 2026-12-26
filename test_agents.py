"""Offline contract tests. Run with python3 -m unittest."""
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

import agent_cli
from config import ConfigStore
from job_manager import JobManager
from llm_backend import stream_completion

# Stand-ins run in their own process and check the actual args, environment and stdin.
STUB = r'''
import json, os, sys
from pathlib import Path
agent = Path(sys.argv[0]).name
args = sys.argv[1:]
if args == ["login","status"]:
    assert "CODEX_API_KEY" not in os.environ
    print("Logged in using ChatGPT", file=sys.stderr)
elif args == ["debug","models"]:
    print(json.dumps({"models":[{"slug":"test-a","visibility":"list"},{"slug":"hidden","visibility":"hide"}]}))
elif args == ["whoami","--format","json"]:
    assert "XAI_API_KEY" not in os.environ
    print('{"isAuthenticated":true,"userInfo":{"email":"private"}}')
elif args == ["models"]:
    print("  * test-g (default)\n  - test-b" if agent == "grok" else "test-google\tGoogle test")
elif args == ["auth","status"]:
    assert "ANTHROPIC_API_KEY" not in os.environ
    print('{"loggedIn":true,"authMethod":"claude.ai"}')
elif args == ["chat","--help"]:
    print("Usage: hermes chat")
else:
    assert {"codex":"exec","hermes":"chat","grok":"--single","claude":"--print"}[agent] in args
    assert "cli-default" not in args and "--resume" not in args
    prompt = sys.stdin.read()
    assert "study prompt" in prompt
    if "--image" in args:
        assert Path(args[args.index("--image")+1]).read_bytes() == b"image"
    if "FINAL FORMAT CHECK" in prompt or "valid JSON object" in prompt:
        text = '{"parts":[{"title":"Introduction","summary":"A test"}]}'
    else:
        text = "<part>1</part>\n## Hello"
    print(json.dumps({"type":"result","text":text}) if agent=="hermes" else text)
'''


class AgentTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.store = ConfigStore(self.root / "config.json")
        env = patch.dict(os.environ, {"PATH": tmp.name, "CODEX_API_KEY": "secret",
                                      "ANTHROPIC_API_KEY": "secret", "XAI_API_KEY": "secret"}, clear=True)
        env.start()
        self.addCleanup(env.stop)

    def install(self, name, code=STUB):
        exe = self.root / name
        exe.write_text("#!" + sys.executable + "\n" + code)
        exe.chmod(0o700)

    def test_explicit_missing_agent_never_falls_back(self):
        for name in agent_cli.NAMES:
            c = self.store.save_update({"provider": name})
            self.assertFalse(c["ready"])
            self.assertEqual(name, c["activeProvider"])
            self.assertFalse(agent_cli.inspect_agent(name)["ok"])

    def test_retired_providers_require_explicit_switch(self):
        for name in ("gemini", "openai"):
            old = {"provider": name, "defaultModel": "old", "geminiApiKey": "secret",
                   "openaiApiKey": "secret", "openaiBaseUrl": "https://example.org",
                   "modelProfiles": {name: {}, "codex": {"defaultModel": "saved"}},
                   "appName": "My notes"}
            self.store.config_file.write_text(json.dumps(old))
            with patch("config.resolve_agy_bin", return_value="/bin/agy"):
                c = self.store.public_view()
            self.assertEqual("none", c["activeProvider"])
            self.assertFalse(c["ready"])
            self.assertEqual([], c["models"])
            self.assertNotIn("secret", json.dumps(c))
            with self.assertRaises(ValueError):
                self.store.save_update({"provider": name})
            with self.assertRaises(RuntimeError):
                stream_completion(cfg={"activeProvider": name}, prompt="topic")
            saved = self.store.save_update({"provider": "codex"})
            self.assertEqual("saved", saved["defaultModel"])
            self.assertEqual("My notes", saved["appName"])
            disk = json.loads(self.store.config_file.read_text())
            self.assertNotIn(name, disk["modelProfiles"])
            self.assertFalse({"geminiApiKey", "openaiApiKey", "openaiBaseUrl"} & disk.keys())

    def test_auto_ignores_http_credentials(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": "key", "OPENAI_API_KEY": "key",
                                     "OPENAI_BASE_URL": "http://localhost:11434/v1"}):
            with patch("config.resolve_agy_bin", return_value=""):
                self.assertEqual("none", self.store.public_view()["activeProvider"])
            with patch("config.resolve_agy_bin", return_value="/bin/agy"):
                self.assertEqual("agy", self.store.public_view()["activeProvider"])

    def test_server_default_is_distinct_from_a_pinned_provider(self):
        with patch.dict(os.environ, {"LECTURE_PROVIDER": "codex"}):
            c = self.store.public_view()
            self.assertEqual(("auto", "codex", "codex"),
                             (c["configuredProvider"], c["serverDefault"], c["activeProvider"]))
            c = self.store.save_update({"provider": "grok"})
            self.assertEqual(("grok", "codex", "grok"),
                             (c["configuredProvider"], c["serverDefault"], c["activeProvider"]))
        with patch.dict(os.environ, {"LECTURE_PROVIDER": ""}), patch("config.resolve_agy_bin", return_value=""):
            self.assertEqual("none", self.store.public_view()["serverDefault"])

    def test_model_preferences_are_separate(self):
        self.store.save_update({"provider":"hermes", "defaultModel":"old", "customModels":"a,b"})
        c = self.store.save_update({"provider":"codex", "discoveredModels":["test-a"]})
        self.assertEqual(["cli-default", "test-a"], [m[0] for m in c["models"]])
        self.assertEqual("old", self.store.save_update({"provider":"hermes"})["defaultModel"])
        self.assertEqual(["test-a"], self.store.save_update({"provider":"codex"})["discoveredModels"])

    def test_job_cannot_silently_switch_providers(self):
        manager = JobManager(self.root/"jobs", self.root/"lectures", self.store, self.root)
        self.store.save_update({"provider":"codex"})
        with patch("job_manager.threading.Thread.start"):
            job = manager.start_job({"topic":"example"})
        self.store.save_update({"provider":"grok"})
        manager._run_worker(job["id"])
        self.assertIn("Select codex", manager.get_job(job["id"])["error"])

    def test_reject_unsupported_images_and_flags(self):
        for name in agent_cli.NAMES:
            with self.assertRaises(ValueError):
                agent_cli.command(name, name, "--unsafe-option", [])
        for name in ("claude","grok","hermes"):
            with self.assertRaises(RuntimeError):
                agent_cli.command(name, name, "", ["one","two"])

    @unittest.skipIf(os.name == "nt", "POSIX executable fixtures")
    def test_account_and_catalogs(self):
        for name, expected in {"codex":["test-a"], "grok":["test-g","test-b"], "agy":["test-google"],
                               "hermes":[], "claude":[]}.items():
            self.install(name)
            info = agent_cli.inspect_agent(name)
            self.assertTrue(info["ok"], info)
            self.assertNotIn("private", str(info))
            self.assertEqual(expected, info["models"])

    @unittest.skipIf(os.name == "nt", "POSIX executable fixtures")
    def test_no_api_key_fallback(self):
        for name, status in {"codex":"Logged in using an API key", "grok":'{"isAuthenticated":false}',
                             "claude":'{"loggedIn":true,"authMethod":"api_key"}'}.items():
            self.install(name, f"print({status!r})")
            with self.assertRaisesRegex(RuntimeError,"verify"):
                stream_completion(cfg={"activeProvider":name},prompt="question")

    @unittest.skipIf(os.name == "nt", "POSIX executable fixtures")
    def test_sampling_and_jobs(self):
        for name in agent_cli.NAMES:
            with self.subTest(name=name):
                self.install(name)
                self.store.save_update({"provider":name})
                images = ["data:image/png;base64,aW1hZ2U="] if name in ("codex","hermes") else []
                events = []
                res = stream_completion(cfg=self.store.load_effective(), prompt="topic", want_json=True,
                                        images_data_urls=images, on_text=lambda t: not events.append(t))
                self.assertEqual("Introduction", json.loads(res["text"])["parts"][0]["title"])
                self.assertEqual([res["text"]],events)
                manager = JobManager(self.root/"jobs",self.root/"lectures", self.store,self.root)
                with patch("job_manager.threading.Thread.start"):
                    job = manager.start_job({"topic":"topic","pauseAfterSyllabus":False})
                manager._run_worker(job["id"])
                result = manager.get_job(job["id"])
                self.assertEqual("done",result["status"],result)
                self.assertFalse(manager._procs)
