"""One-shot study requests via the installed vendors' CLI entry points."""
from __future__ import annotations

import json
import os
import re
import shutil
from pathlib import Path
import subprocess
import tempfile

NAMES = {"codex": "Codex", "grok": "Grok Build", "hermes": "Hermes Agent", "claude": "Claude Code"}
DEFAULT = "cli-default"


def command(provider, executable, model, images):
    cmd = [executable]
    if provider == "codex":
        cmd += ["exec", "--ephemeral", "--sandbox", "read-only", "--ignore-user-config",
                "--no-subagents", "--skip-git-repo-check", "--color", "never"]
        for path in images:
            cmd += ["--image", str(path)]
    elif provider == "claude":
        if images:
            raise RuntimeError("Claude Code uses text only here. Choose a vision provider for images.")
        cmd += ["--print", "--output-format", "text", "--tools", "", "--no-session-persistence",
                "--disable-slash-commands", "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}']
    elif provider == "grok":
        if images:
            raise RuntimeError("Grok Build uses text only here. Choose a vision provider for images.")
        cmd += ["--single", "--output-format", "plain", "--tools", "", "--no-memory",
                "--no-subagents", "--disable-web-search", "--permission-mode", "dontAsk",
                "--max-turns", "1"]
    elif provider == "hermes":
        if len(images) > 1:
            raise RuntimeError("Hermes chat accepts one image. Choose another provider for multiple images.")
        cmd += ["chat", "--query-file", "-", "--oneshot", "--format", "stream-json",
                "--source", "tool", "--ignore-rules", "--toolsets", "clarify", "--max-turns", "1"]
        if images:
            cmd += ["--image", str(images[0])]
    else:
        raise ValueError("Unknown agent")
    if model and model != DEFAULT:
        if model.startswith("-") or any(c.isspace() for c in model):
            raise ValueError("Invalid CLI model ID")
        cmd += ["--model", model]
    if provider == "codex":
        cmd.append("-")
    return cmd


def complete(provider, executable, model, prompt, images, on_text, cancel_check, register_proc):
    """Send via stdin. Keep diagnostics separate from the final model answer."""
    name = NAMES[provider]
    if not executable:
        raise RuntimeError(f"Install {name} and put {provider} on PATH.")
    env = cli_env(provider)
    if provider in ("claude", "codex", "grok"):
        check = inspect_agent(provider, executable, catalog=False)
        if not check["ok"]:
            raise RuntimeError(check["detail"])
    with tempfile.TemporaryDirectory(prefix="lecture-pad-") as folder:
        paths = []
        for i, (mime, data) in enumerate(images):
            suffix = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}.get(mime)
            if not suffix:
                raise ValueError(f"Unsupported image type {mime}")
            path = Path(folder) / f"attachment-{i}.{suffix}"
            path.write_bytes(data)
            paths.append(path)
        cmd = command(provider, executable, model, paths)
        if cancel_check and cancel_check():
            raise RuntimeError("cancelled")
        with subprocess.Popen(cmd, cwd=folder, env=env, stdin=subprocess.PIPE,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                              encoding="utf-8", errors="replace") as proc:
            try:
                if register_proc:
                    register_proc(proc)
                out, _ = proc.communicate(prompt, timeout=180)
            except subprocess.TimeoutExpired as exc:
                proc.kill()
                proc.communicate()
                raise RuntimeError(f"{name} timed out after 180 seconds.") from exc
            finally:
                if register_proc:
                    register_proc(None)
            if cancel_check and cancel_check():
                raise RuntimeError("cancelled")
            if proc.returncode:
                raise RuntimeError(f"{name} exited with code {proc.returncode}. "
                                   f"Check {provider} sign-in and model availability.")
        if provider == "hermes":
            result = {}
            for line in out.splitlines():
                if line.startswith("{"):
                    event = json.loads(line)
                    if event.get("type") == "result":
                        result = event
            if result.get("error") or result.get("exit_code"):
                raise RuntimeError(str(result.get("error") or "Hermes failed")[:300])
            out = result.get("text") or ""
        text = out.strip()
        if not text:
            raise RuntimeError(f"{name} returned no answer. Check your CLI configuration.")
        if on_text and not on_text(text):
            raise RuntimeError("cancelled")
        return {"text": text, "convId": "", "provider": provider, "model": model or DEFAULT}


def cli_env(provider):
    env = os.environ.copy()
    # Don't accidentally bill a shell API key instead of the CLI's own login.
    remove = {
        "claude": ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN",
                   "ANTHROPIC_BASE_URL", "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX",
                   "CLAUDE_CODE_USE_FOUNDRY"),
        "codex": ("CODEX_API_KEY", "OPENAI_API_KEY", "OPENAI_BASE_URL"),
        "grok": ("XAI_API_KEY", "CURSOR_API_KEY", "GROK_API_KEY"),
    }
    for key in ("TELEGRAM_BOT_TOKEN", "ALLOWED_TELEGRAM_IDS", *remove.get(provider, ())):
        env.pop(key, None)
    return env


def inspect_agent(provider, executable=None, *, catalog=True):
    """Return only a short status and model IDs, never the CLI's account record."""
    if provider not in (*NAMES, "agy"):
        raise ValueError("Unknown agent")
    exe = executable or shutil.which(provider)
    if not exe:
        return {"ok": False, "detail": f"Install {provider} and add it to PATH."}

    def run(*args):
        with tempfile.TemporaryDirectory(prefix="lecture-check-") as cwd:
            p = subprocess.run([exe, *args], env=cli_env(provider), cwd=cwd,
                               stdin=subprocess.DEVNULL, capture_output=True, timeout=12,
                               encoding="utf-8", errors="replace")
            if p.returncode:
                raise RuntimeError
            return p.stdout or p.stderr

    models = []
    login = {"claude": "claude auth login", "codex": "codex login", "agy": "agy login",
             "grok": "grok login", "hermes": "hermes model"}[provider]
    try:
        if provider == "codex":
            if "logged in using chatgpt" not in run("login", "status").lower():
                raise RuntimeError
            detail = "Signed in with ChatGPT"
        elif provider == "claude":
            auth = json.loads(run("auth", "status"))
            if not isinstance(auth, dict) or auth.get("loggedIn") is not True or auth.get("authMethod") != "claude.ai":
                raise RuntimeError
            detail = "Signed in with Claude"
        elif provider == "grok":
            status = json.loads(run("whoami", "--format", "json"))
            if not isinstance(status, dict) or status.get("isAuthenticated") is not True:
                raise RuntimeError
            detail = "Signed in to Grok Build"
        elif provider == "agy":
            models = re.findall(r"^([\w.-]+)\t", run("models"), re.M)
            if not models:
                raise RuntimeError
            detail = "Antigravity returned its model list"
        else:
            run("chat", "--help")
            detail = "Hermes installed · Check billing in your Hermes profile"
    except (OSError, ValueError, RuntimeError, subprocess.TimeoutExpired):
        return {"ok": False, "detail": f"Could not verify the account. Check {login} in a terminal."}
    if catalog:
        try:
            if provider == "codex":
                data = json.loads(run("debug", "models"))
                models = [m["slug"] for m in (data if isinstance(data, list) else data["models"])
                          if m.get("visibility") == "list"]
            if provider == "grok":
                models = re.findall(r"^\s*[-*] ([\w.-]+)", run("models"), re.M)
        except (OSError, ValueError, KeyError, TypeError, AttributeError, RuntimeError, subprocess.TimeoutExpired):
            detail += " · Model list unavailable"
    return {"ok": True, "detail": detail, "models": [m for m in models if m != "default"]}
