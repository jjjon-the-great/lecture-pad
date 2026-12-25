#!/usr/bin/env python3
"""
llm_backend.py — Pluggable streaming LLM + multimodal vision backend for Lecture Pad.

Supports local agents (agent_cli.py) and the following providers with ZERO external Python dependencies (pure Python 3 stdlib):
  1. `agy`    — Antigravity CLI (`agy --output-format stream-json --print`)
  2. `gemini` — Google Gemini REST API (`streamGenerateContent?alt=sse`, vision + JSON mode)
  3. `openai` — OpenAI-compatible REST API (`/chat/completions` with `stream: true`;
                works with OpenAI, OpenRouter, Ollama, LM Studio, Groq, etc.)
"""

from __future__ import annotations

import agent_cli
import base64
import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Callable


def _parse_data_url(item: str) -> tuple[str, str]:
    """Returns (mime_type, raw_base64_payload) from a data URL or raw base64 string."""
    s = (item or "").strip()
    m = re.match(r"^data:([^;]+);base64,(.+)$", s, re.DOTALL)
    if m:
        return m.group(1).strip().lower(), m.group(2).strip()
    return "image/png", s


def _file_to_mime_b64(path: Path) -> tuple[str, str]:
    ext = path.suffix.lower()
    mime = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".gif": "image/gif",
    }.get(ext, "image/png")
    return mime, base64.b64encode(path.read_bytes()).decode("ascii")


def decode_data_url_to_file(item: str, out_base: Path) -> Path:
    mime, b64_str = _parse_data_url(item)
    ext = {
        "image/png": ".png",
        "image/jpeg": ".jpg",
        "image/jpg": ".jpg",
        "image/webp": ".webp",
    }.get(mime, ".png")
    out = out_base.with_suffix(ext)
    out.write_bytes(base64.b64decode(b64_str))
    return out


def cleanup_agy_conversation_async(agy_bin: str, conv_id: str | None, shot_dir: Path | None) -> None:
    def _worker() -> None:
        if shot_dir and shot_dir.exists():
            shutil.rmtree(shot_dir, ignore_errors=True)
        if conv_id and agy_bin:
            try:
                subprocess.run(
                    [agy_bin, "conversations", "clean", "-y", conv_id],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=15,
                    check=False,
                )
            except Exception:
                pass

    threading.Thread(target=_worker, daemon=True).start()


def stream_completion(
    *,
    cfg: dict[str, Any],
    prompt: str,
    model: str = "",
    effort: str = "",
    want_json: bool = False,
    images_data_urls: list[str] | None = None,
    image_paths: list[Path] | None = None,
    resume_id: str = "",
    keep_conv: bool = False,
    isolated_cwd: Path | None = None,
    on_text: Callable[[str], bool] | None = None,
    on_tool: Callable[[str], bool] | None = None,
    cancel_check: Callable[[], bool] | None = None,
    register_proc: Callable[[subprocess.Popen | None], None] | None = None,
) -> dict[str, Any]:
    """
    Runs a streaming LLM completion against the active provider in `cfg`.

    Callbacks:
      - `on_text(full_accumulated_text) -> bool`: return False to abort streaming.
      - `on_tool(tool_name) -> bool`: optional tool progress notification (agy).
      - `cancel_check() -> bool`: return True to cancel mid-stream.

    Returns:
      {"text": str, "convId": str, "provider": str, "model": str}
    Raises RuntimeError with a clean user-facing message on error/cancellation.
    """
    prov = (cfg.get("activeProvider") or "none").lower()
    if prov in agent_cli.NAMES:
        instructions = "Answer the study prompt directly. Do not use tools. "
        if want_json:
            instructions += "Return only a valid JSON object without Markdown fences. "
        images = [(mime, base64.b64decode(data)) for mime, data in
                  _collect_image_parts(images_data_urls or [], image_paths or [])]
        return agent_cli.complete(prov, shutil.which(prov), model, instructions + "\n\n" + prompt,
                                  images, on_text, cancel_check, register_proc)
    if prov == "agy":
        return _stream_agy(
            cfg=cfg,
            prompt=prompt,
            model=model,
            effort=effort,
            want_json=want_json,
            images_data_urls=images_data_urls or [],
            image_paths=image_paths or [],
            resume_id=resume_id,
            keep_conv=keep_conv,
            isolated_cwd=isolated_cwd or (Path(tempfile.gettempdir()) / "lecture_pad_agy_cwd"),
            on_text=on_text,
            on_tool=on_tool,
            cancel_check=cancel_check,
            register_proc=register_proc,
        )
    if prov == "gemini":
        return _stream_gemini(
            cfg=cfg,
            prompt=prompt,
            model=model,
            want_json=want_json,
            images_data_urls=images_data_urls or [],
            image_paths=image_paths or [],
            on_text=on_text,
            cancel_check=cancel_check,
        )
    if prov == "openai":
        return _stream_openai(
            cfg=cfg,
            prompt=prompt,
            model=model,
            want_json=want_json,
            images_data_urls=images_data_urls or [],
            image_paths=image_paths or [],
            on_text=on_text,
            cancel_check=cancel_check,
        )
    raise RuntimeError(
        "No AI provider configured. Open ⚙️ Settings to add a Gemini API key, "
        "OpenAI/Ollama endpoint, or Antigravity CLI (`agy`)."
    )


def _stream_agy(
    *,
    cfg: dict[str, Any],
    prompt: str,
    model: str,
    effort: str,
    want_json: bool,
    images_data_urls: list[str],
    image_paths: list[Path],
    resume_id: str,
    keep_conv: bool,
    isolated_cwd: Path,
    on_text: Callable[[str], bool] | None,
    on_tool: Callable[[str], bool] | None,
    cancel_check: Callable[[], bool] | None,
    register_proc: Callable[[subprocess.Popen | None], None] | None,
) -> dict[str, Any]:
    agy_bin = cfg.get("resolvedAgyBin") or ""
    if not agy_bin:
        raise RuntimeError("Antigravity CLI (`agy`) not found.")

    mid = (model or "").strip() or "gemini-4-carbon-medium"
    eff = (effort or "").strip().lower()
    if re.search(r"-(?:xhigh|high|medium|low)$", mid):
        eff = ""

    cmd = [
        agy_bin,
        "--model",
        mid,
        "--sandbox",
        "--disable-slash-commands",
        "--output-format",
        "stream-json",
    ]
    conv_id = ""
    if resume_id and re.fullmatch(r"[A-Za-z0-9_-]{8,80}", resume_id):
        cmd.extend(["--resume", resume_id])
        conv_id = resume_id
    if eff in ("low", "medium", "high", "xhigh"):
        cmd.extend(["--effort", eff])

    shot_dir: Path | None = None
    all_img_paths: list[Path] = list(image_paths)
    if images_data_urls:
        shot_dir = Path(tempfile.mkdtemp(prefix="lp_shots_", dir=str(isolated_cwd if isolated_cwd.is_dir() else None)))
        for idx, b64_item in enumerate(images_data_urls[:8], start=1):
            try:
                all_img_paths.append(decode_data_url_to_file(str(b64_item), shot_dir / f"image_{idx}"))
            except Exception:
                pass

    full_prompt = prompt
    if all_img_paths:
        dirs = {str(p.parent) for p in all_img_paths}
        for d in sorted(dirs):
            cmd.extend(["--add-dir", d])
        listing = "\n".join(f"  - Image {k}: {p}" for k, p in enumerate(all_img_paths, start=1))
        full_prompt = (
            "CRITICAL EXECUTION INSTRUCTIONS:\n"
            "1. Immediately call `read_file` (or `view_file`) on EVERY attached image below in exact order so you can visually read the page and the student's handwriting/selection:\n"
            f"{listing}\n"
            "2. Do NOT run shell commands, do NOT create or edit files, and do NOT emit any conversational preamble before your required output format.\n"
            "3. After inspecting the image(s), output ONLY the exact response requested below.\n\n"
            + full_prompt
        )
    else:
        full_prompt = (
            "CRITICAL EXECUTION INSTRUCTIONS: Answer directly from the prompt below. "
            "Do NOT invoke any tools (no file reads, no web search, no shell commands), "
            "and output ONLY the exact format requested.\n\n"
            + full_prompt
        )

    if want_json:
        full_prompt += "\n\nFINAL FORMAT CHECK: Output ONLY a single valid raw JSON object (no markdown fences, no commentary before or after)."

    cmd.extend(["--print", full_prompt])
    isolated_cwd.mkdir(parents=True, exist_ok=True)

    env = os.environ.copy()
    env.pop("TELEGRAM_BOT_TOKEN", None)
    env.pop("ALLOWED_TELEGRAM_IDS", None)

    proc: subprocess.Popen[str] | None = None
    try:
        proc = subprocess.Popen(
            cmd,
            cwd=str(isolated_cwd),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            bufsize=1,
            env=env,
        )
        if register_proc:
            register_proc(proc)

        active_resp_step: int | None = None
        step_text = ""
        final_text: str | None = None
        saw_error: str | None = None

        assert proc.stdout is not None
        for raw_line in proc.stdout:
            if cancel_check and cancel_check():
                proc.terminate()
                raise RuntimeError("cancelled")
            line = raw_line.strip()
            if not line.startswith("{"):
                continue
            try:
                ev = json.loads(line)
            except Exception:
                continue
            if not isinstance(ev, dict):
                continue
            etype = ev.get("event")
            if etype == "init":
                conv_id = ev.get("conversation_id") or conv_id
            elif etype == "step_update":
                su = ev.get("step_update") or {}
                conv_id = su.get("conversation_id") or conv_id
                stype = su.get("step_type")
                sidx = su.get("step_index")
                if stype == "tool":
                    active_resp_step = None
                    step_text = ""
                    if on_tool and not on_tool(su.get("tool_name") or "read_file"):
                        proc.terminate()
                        raise RuntimeError("cancelled")
                elif stype == "agent_response":
                    if active_resp_step != sidx:
                        active_resp_step = sidx
                        step_text = ""
                    delta = su.get("text_delta") or ""
                    if delta:
                        step_text += delta
                        if on_text and not on_text(step_text):
                            proc.terminate()
                            raise RuntimeError("cancelled")
            elif etype == "result":
                res = ev.get("result") or {}
                if isinstance(res, dict):
                    conv_id = res.get("conversation_id") or conv_id
                    status = res.get("status")
                    if status == "SUCCESS":
                        final_text = res.get("response")
                    else:
                        saw_error = str(res.get("error") or res.get("response") or f"agy status: {status}")

        ret = proc.wait(timeout=15)
        stderr_out = (proc.stderr.read() if proc.stderr else "").strip()
        out_text = (final_text if final_text is not None else step_text).strip()
        if (ret != 0 or saw_error) and not out_text:
            raise RuntimeError((saw_error or stderr_out or f"agy exited with code {ret}")[:400])
        return {"text": out_text, "convId": conv_id, "provider": "agy", "model": mid}
    finally:
        if register_proc:
            register_proc(None)
        if proc and proc.poll() is None:
            try:
                proc.terminate()
                proc.wait(timeout=3)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass
        cleanup_agy_conversation_async(agy_bin, None if keep_conv else conv_id, shot_dir)


def _collect_image_parts(images_data_urls: list[str], image_paths: list[Path]) -> list[tuple[str, str]]:
    parts: list[tuple[str, str]] = []
    for p in image_paths[:8]:
        try:
            if p.is_file():
                parts.append(_file_to_mime_b64(p))
        except Exception:
            pass
    for item in images_data_urls[:8]:
        try:
            parts.append(_parse_data_url(str(item)))
        except Exception:
            pass
    return parts[:8]


def _stream_gemini(
    *,
    cfg: dict[str, Any],
    prompt: str,
    model: str,
    want_json: bool,
    images_data_urls: list[str],
    image_paths: list[Path],
    on_text: Callable[[str], bool] | None,
    cancel_check: Callable[[], bool] | None,
) -> dict[str, Any]:
    api_key = (cfg.get("geminiApiKey") or "").strip()
    if not api_key:
        raise RuntimeError("Gemini API key is missing. Set it in ⚙️ Settings or GEMINI_API_KEY.")

    mid = (model or "").strip() or "gemini-2.5-flash"
    # If a stale agy/openai model id was sent from localStorage, fall back cleanly
    if mid.startswith(("claude-", "gpt-", "o1", "o3")) or "carbon" in mid or "neon" in mid or "hydrogen" in mid:
        mid = "gemini-2.5-flash"

    parts: list[dict[str, Any]] = []
    for mime, b64 in _collect_image_parts(images_data_urls, image_paths):
        parts.append({"inline_data": {"mime_type": mime, "data": b64}})

    final_prompt = prompt
    if want_json:
        final_prompt += "\n\nFINAL FORMAT CHECK: Output ONLY a single valid raw JSON object (no markdown fences, no commentary before or after)."
    parts.append({"text": final_prompt})

    body: dict[str, Any] = {
        "contents": [{"role": "user", "parts": parts}],
    }
    if want_json:
        body["generationConfig"] = {"responseMimeType": "application/json"}

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{urllib.parse.quote(mid, safe='')}:streamGenerateContent?alt=sse&key={urllib.parse.quote(api_key, safe='')}"
    )
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    acc = ""
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            for raw_line in resp:
                if cancel_check and cancel_check():
                    raise RuntimeError("cancelled")
                line = raw_line.decode("utf-8", errors="replace").strip()
                if not line.startswith("data:"):
                    continue
                payload_str = line[5:].strip()
                if not payload_str or payload_str == "[DONE]":
                    continue
                try:
                    chunk = json.loads(payload_str)
                except Exception:
                    continue
                cands = chunk.get("candidates") or []
                if not cands:
                    continue
                cparts = (cands[0].get("content") or {}).get("parts") or []
                delta = "".join(p.get("text", "") for p in cparts if isinstance(p, dict) and not p.get("thought"))
                if delta:
                    acc += delta
                    if on_text and not on_text(acc):
                        raise RuntimeError("cancelled")
    except urllib.error.HTTPError as he:
        err_body = he.read().decode("utf-8", errors="replace")[:400]
        raise RuntimeError(f"Gemini API HTTP {he.code}: {err_body}") from he
    except urllib.error.URLError as ue:
        raise RuntimeError(f"Gemini API network error: {ue.reason}") from ue

    return {"text": acc.strip(), "convId": "", "provider": "gemini", "model": mid}


def _stream_openai(
    *,
    cfg: dict[str, Any],
    prompt: str,
    model: str,
    want_json: bool,
    images_data_urls: list[str],
    image_paths: list[Path],
    on_text: Callable[[str], bool] | None,
    cancel_check: Callable[[], bool] | None,
) -> dict[str, Any]:
    api_key = (cfg.get("openaiApiKey") or "").strip()
    base_url = (cfg.get("openaiBaseUrl") or "https://api.openai.com/v1").strip().rstrip("/")
    is_local = base_url.startswith("http://127.0.0.1") or base_url.startswith("http://localhost")
    if not api_key and not is_local:
        raise RuntimeError("OpenAI API key is missing. Set it in ⚙️ Settings or OPENAI_API_KEY.")

    mid = (model or "").strip() or "gpt-4o"
    if "carbon" in mid or "neon" in mid or "hydrogen" in mid:
        mid = "gpt-4o"

    final_prompt = prompt
    if want_json:
        final_prompt += "\n\nFINAL FORMAT CHECK: Output ONLY a single valid raw JSON object (no markdown fences, no commentary before or after)."

    img_parts = _collect_image_parts(images_data_urls, image_paths)
    if img_parts:
        content: Any = [{"type": "text", "text": final_prompt}]
        for mime, b64 in img_parts:
            content.append({"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}})
    else:
        content = final_prompt

    body: dict[str, Any] = {
        "model": mid,
        "stream": True,
        "messages": [{"role": "user", "content": content}],
    }
    if want_json:
        body["response_format"] = {"type": "json_object"}

    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    req = urllib.request.Request(
        f"{base_url}/chat/completions",
        data=json.dumps(body).encode("utf-8"),
        headers=headers,
        method="POST",
    )

    acc = ""
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            for raw_line in resp:
                if cancel_check and cancel_check():
                    raise RuntimeError("cancelled")
                line = raw_line.decode("utf-8", errors="replace").strip()
                if not line.startswith("data:"):
                    continue
                payload_str = line[5:].strip()
                if not payload_str or payload_str == "[DONE]":
                    continue
                try:
                    chunk = json.loads(payload_str)
                except Exception:
                    continue
                choices = chunk.get("choices") or []
                if not choices:
                    continue
                delta = (choices[0].get("delta") or {}).get("content") or ""
                if delta:
                    acc += delta
                    if on_text and not on_text(acc):
                        raise RuntimeError("cancelled")
    except urllib.error.HTTPError as he:
        err_body = he.read().decode("utf-8", errors="replace")[:400]
        raise RuntimeError(f"OpenAI API HTTP {he.code}: {err_body}") from he
    except urllib.error.URLError as ue:
        raise RuntimeError(f"OpenAI API network error: {ue.reason}") from ue

    return {"text": acc.strip(), "convId": "", "provider": "openai", "model": mid}
