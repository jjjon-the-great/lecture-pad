#!/usr/bin/env python3
"""
server.py — Local backend for Lecture Pad.

Provides:
  - Local agent CLIs for lecture generation, chat and image analysis
  - Persistent disk storage (`data/`) for lectures, ink strokes, uploaded PDFs, and config
  - Optional local PDF library, study roadmap, LaTeX studio bridge, and Spotify Connect
  - Zero required external Python dependencies (pure Python 3 stdlib; optional `pypdf` for PDF slicing)
"""

from __future__ import annotations

import agent_cli
import argparse
import base64
import json
import mimetypes
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from datetime import datetime
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse
import urllib.request

from config import ConfigStore
from documents_library import SMART_SHELVES, scan_documents_library
from job_manager import JobManager
from llm_backend import cleanup_agy_conversation_async, stream_completion
from spotify_bridge import SpotifyBridge
from roadmap_bridge import (
    build_pdf_scope_index,
    build_roadmap_spine_digest,
    get_roadmap_path,
    parse_roadmap,
    save_local_check,
    slice_node_pdfs,
    sync_checks_to_roadmap_file,
)
from studio_bridge import (
    build_imported_lecture_record,
    discover_studios,
    render_pdf_page_png,
)

PAD_DIR = Path(__file__).resolve().parent
# Desktop installations keep user files outside the (often read-only) app bundle.
DATA_DIR = Path(os.environ.get("LECTUREPAD_DATA_DIR") or PAD_DIR / "data").expanduser().resolve()
LEC_DIR = DATA_DIR / "lectures"
BOOK_DIR = DATA_DIR / "books"
INK_DIR = DATA_DIR / "ink"
SLIDE_CACHE_DIR = DATA_DIR / "slide_cache"
NOTES_CACHE_DIR = DATA_DIR / "notes_cache"
TIKZ_CACHE_DIR = DATA_DIR / "tikz_cache"
JOBS_DIR = DATA_DIR / "jobs"
CONFIG = ConfigStore(DATA_DIR / "config.json")
SPOTIFY = SpotifyBridge(DATA_DIR / "spotify_auth.json")
HIDDEN_STUDIOS_FILE = DATA_DIR / "hidden_studios.json"
ACTIVE_PROFILE_FILE = DATA_DIR / "active_profile.json"
ROADMAP_STATE_FILE = DATA_DIR / "roadmap_state.json"
OPERATOR_SESSION_FILE = DATA_DIR / "operator_session.json"
_OPERATOR_LOCK = threading.Lock()


def _default_operator_session() -> dict:
    return {
        "convId": "",
        "mode": "operator",  # operator | dev
        "model": "gemini-4-neon-medium",
        "effort": "medium",
        "open": False,
        "messages": [],
        "updatedAt": int(time.time() * 1000),
    }


def load_operator_session() -> dict:
    with _OPERATOR_LOCK:
        if not OPERATOR_SESSION_FILE.is_file():
            return _default_operator_session()
        try:
            data = json.loads(OPERATOR_SESSION_FILE.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                base = _default_operator_session()
                base.update(data)
                if not isinstance(base.get("messages"), list):
                    base["messages"] = []
                return base
        except Exception:
            pass
        return _default_operator_session()


def save_operator_session(sess: dict) -> dict:
    with _OPERATOR_LOCK:
        sess["updatedAt"] = int(time.time() * 1000)
        if isinstance(sess.get("messages"), list) and len(sess["messages"]) > 120:
            sess["messages"] = sess["messages"][-120:]
        OPERATOR_SESSION_FILE.parent.mkdir(parents=True, exist_ok=True)
        tmp = OPERATOR_SESSION_FILE.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(sess, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(tmp, OPERATOR_SESSION_FILE)
        return sess
DEFAULT_PROFILE_MD = PAD_DIR / "profile.example.md"
NOTES_FILE = DATA_DIR / "pedagogical_notes.md"
ISOLATED_CWD = Path(tempfile.gettempdir()) / "lecture_pad_agy_cwd"
JOBS = JobManager(JOBS_DIR, LEC_DIR, CONFIG, ISOLATED_CWD)


def get_pedagogical_memory_file(cfg: dict | None = None) -> Path | None:
    c = cfg or CONFIG.load_effective()
    raw = (c.get("pedagogicalMemoryPath") or "").strip()
    if raw:
        p = Path(raw).expanduser()
        if p.is_file():
            return p
    local_cand = DATA_DIR / "pedagogical_memory.md"
    return local_cand if local_cand.is_file() else None

SAFE_ID_RE = re.compile(r"^[A-Za-z0-9_\-]{1,80}$")


_WEATHER_CACHE: dict = {"ts": 0.0, "data": None}
WMO_DESC = {
    0: "Clear Sky", 1: "Mainly Clear", 2: "Partly Cloudy", 3: "Overcast",
    45: "Fog", 48: "Rime Fog", 51: "Light Drizzle", 53: "Drizzle", 55: "Dense Drizzle",
    61: "Light Rain", 63: "Rain", 65: "Heavy Rain", 71: "Light Snow", 73: "Snow", 75: "Heavy Snow",
    80: "Rain Showers", 81: "Showers", 82: "Heavy Showers", 95: "Thunderstorm", 96: "Hail Storm", 99: "Severe Storm",
}


def fetch_weather(force: bool = False) -> dict:
    cfg = CONFIG.load_effective()
    wcfg = cfg.get("weather") or {}
    if not wcfg.get("enabled") or wcfg.get("lat") is None or wcfg.get("lon") is None:
        return {
            "ok": False,
            "configured": False,
            "city": wcfg.get("city") or "",
            "desc": "Enable in ⚙️ Settings",
        }
    city = wcfg.get("city") or "Local"
    lat = wcfg["lat"]
    lon = wcfg["lon"]
    now = time.time()
    if (
        not force
        and _WEATHER_CACHE["data"]
        and _WEATHER_CACHE["data"].get("_key") == (lat, lon)
        and (now - _WEATHER_CACHE["ts"]) < 900
    ):
        return _WEATHER_CACHE["data"]
    url = (
        "https://api.open-meteo.com/v1/forecast"
        f"?latitude={lat}&longitude={lon}"
        "&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day"
        "&timezone=auto"
    )
    try:
        with urllib.request.urlopen(url, timeout=4) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
        cur = raw.get("current") or {}
        code = int(cur.get("weather_code", 0))
        data = {
            "ok": True,
            "configured": True,
            "_key": (lat, lon),
            "city": city,
            "temp": cur.get("temperature_2m"),
            "feels": cur.get("apparent_temperature"),
            "humidity": cur.get("relative_humidity_2m"),
            "wind": cur.get("wind_speed_10m"),
            "code": code,
            "isDay": bool(cur.get("is_day", 1)),
            "desc": WMO_DESC.get(code, "Clear"),
            "updated": cur.get("time", ""),
        }
        _WEATHER_CACHE["ts"] = now
        _WEATHER_CACHE["data"] = data
        return data
    except Exception as exc:
        if _WEATHER_CACHE["data"]:
            return _WEATHER_CACHE["data"]
        return {"ok": False, "configured": True, "city": city, "desc": "Offline", "error": str(exc)}


def parse_today_schedule() -> dict:
    now = datetime.now()
    today_iso = now.strftime("%Y-%m-%d")
    weekday = now.strftime("%A")
    now_mins = now.hour * 60 + now.minute
    cfg = CONFIG.load_effective()
    sdir_raw = (cfg.get("scheduleDir") or "").strip()
    if not sdir_raw:
        return {
            "ok": True,
            "configured": False,
            "date": today_iso,
            "weekday": weekday,
            "now": now.strftime("%H:%M"),
            "source": "",
            "current": None,
            "next": None,
            "blocks": [],
            "weekFile": "",
            "raw": "",
        }
    sched_dir = Path(sdir_raw).expanduser()
    week_fp = sched_dir / "week.md"
    sched_fp = sched_dir / "schedule.md"

    blocks: list[dict] = []
    source = "schedule.md"
    raw_preview = ""

    def to_mins(hhmm: str) -> int:
        h, m = hhmm.split(":")
        return int(h) * 60 + int(m)

    # 1. Try active day section in week.md
    if week_fp.is_file():
        wtxt = week_fp.read_text(encoding="utf-8", errors="replace")
        raw_preview = wtxt
        in_today = False
        for ln in wtxt.splitlines():
            if ln.startswith("## "):
                in_today = (today_iso in ln)
                continue
            if in_today:
                m = re.match(r"^\s*-\s*\[([ xX])\]\s*\*\*(\d{2}:\d{2})\s*[-–]\s*(\d{2}:\d{2})\*\*\s*\|\s*(.+)$", ln)
                if m:
                    done = m.group(1).lower() == "x"
                    st, en, title = m.group(2), m.group(3), m.group(4).strip()
                    blocks.append({"start": st, "end": en, "startM": to_mins(st), "endM": to_mins(en), "title": title, "done": done})
        if blocks:
            source = "week.md"

    # 2. Fallback to schedule.md recurring events for today's weekday
    if not blocks and sched_fp.is_file():
        stxt = sched_fp.read_text(encoding="utf-8", errors="replace")
        if not raw_preview:
            raw_preview = stxt
        for ln in stxt.splitlines():
            if not ln.startswith("|"):
                continue
            cols = [c.strip() for c in ln.strip().strip("|").split("|")]
            if len(cols) >= 3 and weekday.lower() in cols[0].lower():
                tm = re.search(r"(\d{2}:\d{2})\s*[-–]\s*(\d{2}:\d{2})", cols[1])
                if tm:
                    st, en = tm.group(1), tm.group(2)
                    loc = f" [{cols[4]}]" if len(cols) > 4 and cols[4] and cols[4] != "—" else ""
                    blocks.append({"start": st, "end": en, "startM": to_mins(st), "endM": to_mins(en), "title": f"{cols[2]}{loc}", "done": False})
        blocks.sort(key=lambda b: b["startM"])

    current = None
    nxt = None
    for b in blocks:
        end_m = b["endM"] if b["endM"] >= b["startM"] else b["endM"] + 24 * 60
        if b["startM"] <= now_mins < end_m:
            current = {**b, "leftMin": end_m - now_mins}
        elif b["startM"] > now_mins and nxt is None:
            nxt = {**b, "inMin": b["startM"] - now_mins}

    return {
        "ok": True,
        "configured": True,
        "date": today_iso,
        "weekday": weekday,
        "now": now.strftime("%H:%M"),
        "source": source,
        "current": current,
        "next": nxt,
        "blocks": blocks,
        "weekFile": str(week_fp),
        "raw": raw_preview[:6000],
    }


def ensure_dirs() -> None:
    for d in (DATA_DIR, LEC_DIR, BOOK_DIR, INK_DIR, SLIDE_CACHE_DIR, NOTES_CACHE_DIR, TIKZ_CACHE_DIR, ISOLATED_CWD, ISOLATED_CWD / "shots"):
        d.mkdir(parents=True, exist_ok=True)


_TIKZ_FORBIDDEN = re.compile(
    r"\\(?:write18|immediate|openin|openout|input|include|catcode|newwrite|read|csname)\b",
    re.IGNORECASE,
)


def render_tikz_to_svg(raw_code: str) -> str:
    """Compiles a LaTeX tikz-cd / tikzpicture snippet into a theme-colored standalone SVG, cached by SHA-256."""
    import hashlib

    code = (raw_code or "").strip()
    if not code:
        raise ValueError("Empty diagram code")
    if _TIKZ_FORBIDDEN.search(code):
        raise ValueError("Disallowed LaTeX primitive in diagram")

    if "\\begin{tikzcd}" not in code and "\\begin{tikzpicture}" not in code:
        body = "\\begin{tikzcd}[column sep=large, row sep=large]\n" + code + "\n\\end{tikzcd}"
    else:
        body = code

    # Auto-fix the two most common LLM tikz-cd syntax pitfalls:
    # 1. `column sep=medium` / `row sep=medium` (invalid in tikz-cd; valid keyword is `normal`)
    # 2. Unbraced commas/equals inside quoted arrow labels like "F_{A,B}" -> "{F_{A,B}}"
    body = re.sub(r"(\b(?:column|row)\s+sep\s*=\s*)medium\b", r"\1normal", body)
    def _brace_label(m: re.Match[str]) -> str:
        inner = m.group(1)
        if ("," in inner or "=" in inner) and not (inner.startswith("{") and inner.endswith("}")):
            inner = "{" + inner + "}"
        return f'"{inner}"'
    body = re.sub(r'"([^"]*)"', _brace_label, body)

    digest = hashlib.sha256(body.encode("utf-8")).hexdigest()[:24]
    TIKZ_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_fp = TIKZ_CACHE_DIR / f"{digest}.svg"
    if cache_fp.is_file():
        return cache_fp.read_text(encoding="utf-8")

    tex_doc = (
        "\\documentclass[border=6pt]{standalone}\n"
        "\\usepackage{amsmath,amssymb,mathrsfs,tikz-cd}\n"
        "\\usetikzlibrary{arrows.meta,decorations.pathmorphing,calc}\n"
        "\\begin{document}\n"
        f"{body}\n"
        "\\end{document}\n"
    )
    with tempfile.TemporaryDirectory(prefix="tikz_") as td_str:
        td = Path(td_str)
        (td / "d.tex").write_text(tex_doc, encoding="utf-8")
        r1 = subprocess.run(
            ["pdflatex", "-no-shell-escape", "-interaction=nonstopmode", "-halt-on-error", "d.tex"],
            cwd=td,
            capture_output=True,
            text=True,
            timeout=14,
        )
        if r1.returncode != 0 or not (td / "d.pdf").is_file():
            err_lines = [ln for ln in (r1.stdout or "").splitlines() if ln.startswith("!") or "Error" in ln]
            raise RuntimeError("; ".join(err_lines[:3]) or "pdflatex failed")
        r2 = subprocess.run(
            ["dvisvgm", "--pdf", "--no-fonts", "-o", "d.svg", "d.pdf"],
            cwd=td,
            capture_output=True,
            text=True,
            timeout=12,
        )
        if r2.returncode != 0 or not (td / "d.svg").is_file():
            raise RuntimeError((r2.stderr or "dvisvgm failed")[:200])
        svg = (td / "d.svg").read_text(encoding="utf-8", errors="replace")

    # Strip XML declaration/comment, scope glyph IDs by hash so multiple SVGs on one page never collide,
    # and map black strokes/fills to currentColor so diagrams adapt to every dark/light theme!
    svg = re.sub(r"<\?xml[^>]*\?>\s*", "", svg)
    svg = re.sub(r"<!--[\s\S]*?-->\s*", "", svg)
    pref = f"t{digest[:8]}_"
    svg = re.sub(r"\bid=(['\"])([A-Za-z0-9_-]+)\1", lambda m: f"id={m.group(1)}{pref}{m.group(2)}{m.group(1)}", svg)
    svg = re.sub(r"((?:xlink:)?href=)(['\"])#([A-Za-z0-9_-]+)\2", lambda m: f"{m.group(1)}{m.group(2)}#{pref}{m.group(3)}{m.group(2)}", svg)
    svg = re.sub(r"stroke=(['\"])(?:#000(?:000)?|black|rgb\(0%,\s*0%,\s*0%\))\1", r"stroke=\1currentColor\1", svg, flags=re.I)
    svg = re.sub(r"fill=(['\"])(?:#000(?:000)?|black|rgb\(0%,\s*0%,\s*0%\))\1", r"fill=\1currentColor\1", svg, flags=re.I)
    # Map tikz-cd white background masks (used by `description` labels & `Rightarrow` double-arrow cores) to var(--well)
    svg = re.sub(r"stroke=(['\"])(?:#fff(?:fff)?|white|rgb\(100%,\s*100%,\s*100%\))\1", r"stroke=\1var(--well)\1", svg, flags=re.I)
    svg = re.sub(r"fill=(['\"])(?:#fff(?:fff)?|white|rgb\(100%,\s*100%,\s*100%\))\1", r"fill=\1var(--well)\1", svg, flags=re.I)
    # Scale pt dimensions up 1.55x to match 17px web monograph math scale
    def _scale_pt(m: re.Match[str]) -> str:
        val = float(m.group(2)) * 1.55
        return f"{m.group(1)}='{val:.1f}pt'"
    svg = re.sub(r"(width|height)=['\"]([\d.]+)pt['\"]", _scale_pt, svg, count=2)
    cache_fp.write_text(svg, encoding="utf-8")
    return svg


def load_hidden_ids() -> set[str]:
    if not HIDDEN_STUDIOS_FILE.is_file():
        return set()
    try:
        return set(json.loads(HIDDEN_STUDIOS_FILE.read_text(encoding="utf-8")) or [])
    except Exception:
        return set()


def add_hidden_id(item_id: str) -> None:
    cur = load_hidden_ids()
    cur.add(item_id)
    atomic_write_json(HIDDEN_STUDIOS_FILE, sorted(cur))


def clear_hidden_ids() -> None:
    if HIDDEN_STUDIOS_FILE.is_file():
        HIDDEN_STUDIOS_FILE.unlink(missing_ok=True)


def get_active_profile() -> tuple[str, str, bool]:
    """Returns `(profile_name, profile_markdown, is_custom)`."""
    if ACTIVE_PROFILE_FILE.is_file():
        try:
            obj = json.loads(ACTIVE_PROFILE_FILE.read_text(encoding="utf-8"))
            content = str(obj.get("content") or "").strip()
            name = str(obj.get("name") or "imported_profile.md").strip()
            if content:
                return name, content, True
        except Exception:
            pass
    if DEFAULT_PROFILE_MD.is_file():
        return DEFAULT_PROFILE_MD.name, DEFAULT_PROFILE_MD.read_text(encoding="utf-8", errors="replace"), False
    return "", "", False


def sync_saved_studio_lecture(saved: dict, slug: str, folder: Path) -> dict:
    """Refreshes plan/conventions and appends any newly compiled LaTeX slides without losing ink or progress."""
    fresh = build_imported_lecture_record(slug, folder)
    saved["conventions"] = fresh["conventions"]
    saved["runningExample"] = fresh["runningExample"]
    saved["refNotes"] = fresh["refNotes"]
    saved["refText"] = fresh["refText"]
    saved["hasRosettaPdf"] = fresh["hasRosettaPdf"]
    saved["rosettaImgUrl"] = fresh["rosettaImgUrl"]
    saved["rosettaPdfUrl"] = fresh["rosettaPdfUrl"]
    saved["prebuiltTotal"] = fresh["prebuiltTotal"]
    saved["outline"] = fresh["outline"]
    saved["minutes"] = fresh["minutes"]
    saved["title"] = fresh["title"]

    all_fresh_slides = (fresh.get("pages") or []) + (fresh.get("prebuiltQueue") or [])
    fresh_by_pno = {s.get("studioPage"): s for s in all_fresh_slides if s.get("studioPage")}
    for p in (saved.get("pages") or []) + (saved.get("prebuiltQueue") or []):
        sp = p.get("studioPage")
        if sp in fresh_by_pno:
            p["part"] = fresh_by_pno[sp]["part"]

    seen_studio_pages = {
        p.get("studioPage")
        for p in (saved.get("pages") or []) + (saved.get("prebuiltQueue") or [])
        if p.get("studioPage")
    }
    new_slides = [s for s in all_fresh_slides if s.get("studioPage") not in seen_studio_pages]
    if new_slides:
        saved.setdefault("prebuiltQueue", []).extend(new_slides)
    return saved


def safe_id(raw: str) -> str:
    s = unquote(raw or "").strip()
    if not SAFE_ID_RE.match(s):
        raise ValueError(f"Invalid identifier: {raw!r}")
    return s


def atomic_write_json(path: Path, obj: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{uuid.uuid4().hex[:8]}.tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, path)


def atomic_write_bytes(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{uuid.uuid4().hex[:8]}.tmp")
    tmp.write_bytes(data)
    os.replace(tmp, path)


def resolve_model_and_effort(model_id: str | None, effort: str | None, cfg: dict | None = None) -> tuple[str, str | None]:
    c = cfg or CONFIG.load_effective()
    mid = (model_id or "").strip()
    eff = (effort or "").strip().lower() or None
    models = CONFIG.models_for_provider(c)
    valid_ids = {m[0] for m in models}
    default_mid = CONFIG.default_model_id(c)

    if not mid or mid == "auto":
        mid = default_mid

    if c["activeProvider"] == "agy":
        legacy_map = {
            "claude-opus-5-5": "claude-opus-5-5-high",
            "claude-sonnet-5-5": "claude-sonnet-5-5-medium",
            "claude-haiku-5-5": "gemini-4-neon-low",
            "claude-fable-5-2": "gemini-4-carbon-high",
        }
        if mid in legacy_map:
            mid = legacy_map[mid]
        if eff in ("low", "medium", "high", "xhigh"):
            base_m = re.sub(r"-(low|medium|high|xhigh)$", "", mid)
            candidate = f"{base_m}-{eff}"
            if candidate in valid_ids:
                mid = candidate
        if mid not in valid_ids:
            mid = default_mid

    return (mid if mid in valid_ids else default_mid), eff


def format_input_turns(inp: object) -> str:
    if isinstance(inp, str):
        return inp
    if isinstance(inp, list):
        parts: list[str] = []
        for idx, turn in enumerate(inp):
            if not isinstance(turn, dict):
                continue
            role = str(turn.get("role") or "user").upper()
            content = str(turn.get("content") or "").strip()
            if not content:
                continue
            if idx == 0 and role == "USER" and len(inp) > 1:
                parts.append(f"SYSTEM / TUTOR INSTRUCTIONS:\n{content}")
            else:
                label = "STUDENT" if role == "USER" else "TUTOR"
                parts.append(f"[{label}]\n{content}")
        return "\n\n".join(parts)
    return str(inp or "")


def extract_json_object(text: str) -> object:
    s = text.strip()
    # Strip markdown code fences if present
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", s, re.IGNORECASE)
    if fence:
        candidate = fence.group(1).strip()
        try:
            return json.loads(candidate)
        except Exception:
            pass
    try:
        return json.loads(s)
    except Exception:
        pass
    # Find outermost balanced {...}
    start = s.find("{")
    end = s.rfind("}")
    if start >= 0 and end > start:
        return json.loads(s[start : end + 1])
    raise ValueError("Model response did not contain valid JSON.")





def decode_data_url_image(item: str, out_base: Path) -> Path:
    if item.startswith("data:"):
        header, b64 = item.split(",", 1)
        ext = ".png" if "image/png" in header else ".jpg"
    else:
        b64 = item
        ext = ".jpg"
    raw = base64.b64decode(b64)
    out_path = out_base.with_suffix(ext)
    out_path.write_bytes(raw)
    return out_path


class LecturePadHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args: object) -> None:
        if sys.stderr is not None:
            sys.stderr.write(f"[lecture-pad] {self.address_string()} - {fmt % args}\n")

    def _send_json(self, obj: object, status: int = 200) -> None:
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_bytes(
        self, data: bytes, content_type: str, status: int = 200, *, cache_control: str = "no-store"
    ) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", cache_control)
        self.end_headers()
        self.wfile.write(data)

    def _read_body(self) -> bytes:
        length = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(length) if length > 0 else b""

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        try:
            if path in ("/", "/index.html"):
                html_path = PAD_DIR / "index.html"
                if not html_path.exists():
                    self._send_json({"error": "index.html not found"}, 404)
                    return
                self._send_bytes(html_path.read_bytes(), "text/html; charset=utf-8")
                return

            if path.startswith("/static/"):
                static_root = (PAD_DIR / "static").resolve()
                rel = unquote(path.removeprefix("/static/")).lstrip("/")
                target = (static_root / rel).resolve()
                try:
                    target.relative_to(static_root)
                except ValueError:
                    self._send_json({"error": "Forbidden"}, 403)
                    return
                if not target.is_file():
                    self._send_json({"error": "Static asset not found"}, 404)
                    return
                ctype = {
                    ".css": "text/css; charset=utf-8",
                    ".js": "application/javascript; charset=utf-8",
                    ".svg": "image/svg+xml",
                    ".png": "image/png",
                    ".json": "application/json; charset=utf-8",
                }.get(target.suffix.lower(), "application/octet-stream")
                # Reuse the botanical prints when navigating between themes.
                cache = "private, max-age=3600" if ctype == "image/png" else "no-store"
                self._send_bytes(target.read_bytes(), ctype, cache_control=cache)
                return

            if path == "/api/config":
                self._send_json(CONFIG.public_view())
                return

            if path == "/api/health":
                pub = CONFIG.public_view()
                cfg = CONFIG.load_effective()
                ped_fp = get_pedagogical_memory_file(cfg)
                self._send_json(
                    {
                        "ok": pub["ready"],
                        "provider": pub["activeProvider"],
                        "statusDetail": pub["statusDetail"],
                        "appName": pub["appName"],
                        "hasAgy": pub["hasAgy"],
                        "operatorEnabled": pub["operatorEnabled"],
                        "agyBin": pub["resolvedAgyBin"],
                        "models": pub["models"],
                        "defaultModel": pub["defaultModel"],
                        "hasPedagogicalMemory": bool(ped_fp and ped_fp.is_file()),
                    }
                )
                return

            if path == "/api/pedagogical-memory":
                cfg = CONFIG.load_effective()
                prof_name, prof_text, is_custom = get_active_profile()
                ped_fp = get_pedagogical_memory_file(cfg)
                mem = (
                    ped_fp.read_text(encoding="utf-8", errors="replace")
                    if ped_fp and ped_fp.is_file()
                    else ""
                )
                notes = (
                    NOTES_FILE.read_text(encoding="utf-8", errors="replace")
                    if NOTES_FILE.is_file()
                    else ""
                )
                rm_path = get_roadmap_path(cfg.get("roadmapPath", ""))
                rm_data = parse_roadmap(rm_path, ROADMAP_STATE_FILE, discover_studios(cfg.get("studioDirs")))
                spine = build_roadmap_spine_digest(rm_data)
                self._send_json(
                    {
                        "ok": True,
                        "profileName": prof_name,
                        "profile": prof_text,
                        "isCustomProfile": is_custom,
                        "defaultProfilePath": str(DEFAULT_PROFILE_MD),
                        "memory": mem,
                        "notes": notes,
                        "roadmapSpine": spine,
                        "sourcePath": str(ped_fp) if ped_fp else "",
                    }
                )
                return

            if path == "/api/operator/session":
                self._send_json(load_operator_session())
                return

            if path == "/api/roadmap":
                cfg = CONFIG.load_effective()
                rm_path = get_roadmap_path(cfg.get("roadmapPath", ""))
                rm_data = parse_roadmap(rm_path, ROADMAP_STATE_FILE, discover_studios(cfg.get("studioDirs")), LEC_DIR)
                rm_data["spine"] = build_roadmap_spine_digest(rm_data)
                self._send_json(rm_data)
                return

            if path.startswith("/api/roadmap/slice/"):
                nid = unquote(path.removeprefix("/api/roadmap/slice/")).strip()
                if not re.match(r"^[PG]\d+\.\d+$", nid, re.IGNORECASE):
                    self._send_json({"error": "Invalid roadmap node ID"}, 400)
                    return
                cfg = CONFIG.load_effective()
                rm_path = get_roadmap_path(cfg.get("roadmapPath", ""))
                rm_data = parse_roadmap(rm_path, ROADMAP_STATE_FILE, discover_studios(cfg.get("studioDirs")))
                sliced = slice_node_pdfs(rm_data, nid)
                self._send_json(sliced)
                return

            if path == "/api/profile/download":
                prof_name, prof_text, _ = get_active_profile()
                fname = re.sub(r"[^A-Za-z0-9._\-]", "_", prof_name or "student_profile.md")
                data = prof_text.encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/markdown; charset=utf-8")
                self.send_header("Content-Disposition", f'attachment; filename="{fname}"')
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return

            if path == "/api/store/lectures":
                cfg = CONFIG.load_effective()
                studios = discover_studios(cfg.get("studioDirs"))
                hidden = load_hidden_ids()
                by_id: dict[str, dict] = {}
                for p in LEC_DIR.glob("*.json"):
                    try:
                        obj = json.loads(p.read_text(encoding="utf-8"))
                        lid = obj.get("id")
                        if not lid or lid in hidden:
                            continue
                        if lid in studios:
                            obj = sync_saved_studio_lecture(obj, lid, studios[lid])
                        by_id[lid] = obj
                    except Exception:
                        pass
                for slug, folder in studios.items():
                    if slug not in by_id and slug not in hidden:
                        try:
                            by_id[slug] = build_imported_lecture_record(slug, folder)
                        except Exception:
                            pass
                items = sorted(by_id.values(), key=lambda x: x.get("updated") or 0, reverse=True)
                self._send_json({"items": items})
                return

            if path.startswith("/api/store/lectures/"):
                lid = safe_id(path.removeprefix("/api/store/lectures/"))
                cfg = CONFIG.load_effective()
                studios = discover_studios(cfg.get("studioDirs"))
                fp = LEC_DIR / f"{lid}.json"
                if fp.is_file():
                    obj = json.loads(fp.read_text(encoding="utf-8"))
                    if lid in studios:
                        obj = sync_saved_studio_lecture(obj, lid, studios[lid])
                        atomic_write_json(fp, obj)
                    self._send_json({"item": obj})
                    return
                if lid in studios:
                    obj = build_imported_lecture_record(lid, studios[lid])
                    atomic_write_json(fp, obj)
                    self._send_json({"item": obj})
                    return
                self._send_json({"item": None}, 404)
                return

            if path.startswith("/api/studios/"):
                rest = path.removeprefix("/api/studios/").split("/")
                slug = safe_id(rest[0])
                cfg = CONFIG.load_effective()
                studios = discover_studios(cfg.get("studioDirs"))
                if slug not in studios:
                    self._send_json({"error": "Studio not found"}, 404)
                    return
                folder = studios[slug]
                if len(rest) == 3 and rest[1] == "slide" and rest[2].endswith(".png"):
                    pno = int(rest[2].removesuffix(".png"))
                    pdf_fp = folder / "lecture_board.pdf"
                    if not pdf_fp.is_file():
                        self._send_json({"error": "lecture_board.pdf not found"}, 404)
                        return
                    png_fp = render_pdf_page_png(pdf_fp, pno, SLIDE_CACHE_DIR, dpi=360)
                    self._send_bytes(png_fp.read_bytes(), "image/png")
                    return
                if len(rest) == 2 and rest[1] == "rosetta.png":
                    ros_fp = folder / "rosetta_stone.pdf"
                    if not ros_fp.is_file():
                        self._send_json({"error": "rosetta_stone.pdf not found"}, 404)
                        return
                    png_fp = render_pdf_page_png(ros_fp, 1, SLIDE_CACHE_DIR, dpi=360)
                    self._send_bytes(png_fp.read_bytes(), "image/png")
                    return
                if len(rest) == 3 and rest[1] == "pdf" and rest[2].lower().endswith(".pdf"):
                    fname = Path(unquote(rest[2])).name
                    pdf_fp = (folder / fname).resolve()
                    if pdf_fp.parent != folder.resolve() or not pdf_fp.is_file():
                        self._send_json({"error": "PDF not found"}, 404)
                        return
                    self._send_bytes(pdf_fp.read_bytes(), "application/pdf")
                    return

            if path.startswith("/api/store/ink/"):
                rest = path.removeprefix("/api/store/ink/").split("/")
                if len(rest) != 2:
                    self._send_json({"error": "bad ink path"}, 400)
                    return
                oid, page_idx = safe_id(rest[0]), int(rest[1])
                fp = INK_DIR / f"{oid}_p{page_idx}.json"
                if not fp.is_file():
                    self._send_json({"item": None})
                    return
                self._send_json({"item": json.loads(fp.read_text(encoding="utf-8"))})
                return

            if path == "/api/store/books":
                cfg = CONFIG.load_effective()
                hidden = load_hidden_ids()
                items, _ = scan_documents_library(DATA_DIR, BOOK_DIR, hidden, cfg.get("documentsDir", ""))
                rm_data = parse_roadmap(get_roadmap_path(cfg.get("roadmapPath", "")), ROADMAP_STATE_FILE, discover_studios(cfg.get("studioDirs")))
                scope_idx = build_pdf_scope_index(rm_data)
                for b in items:
                    fn_low = str(b.get("name") or "").lower()
                    if fn_low in scope_idx:
                        b["roadmapScope"] = scope_idx[fn_low]
                self._send_json(
                    {
                        "items": items,
                        "shelves": [{"id": s[0], "label": s[1], "rank": s[2]} for s in SMART_SHELVES],
                    }
                )
                return

            if path.startswith("/api/store/books/"):
                bid = safe_id(path.removeprefix("/api/store/books/"))
                cfg = CONFIG.load_effective()
                hidden = load_hidden_ids()
                items, _ = scan_documents_library(DATA_DIR, BOOK_DIR, hidden, cfg.get("documentsDir", ""))
                rm_data = parse_roadmap(get_roadmap_path(cfg.get("roadmapPath", "")), ROADMAP_STATE_FILE, discover_studios(cfg.get("studioDirs")))
                scope_idx = build_pdf_scope_index(rm_data)
                for b in items:
                    if b["id"] == bid:
                        fn_low = str(b.get("name") or "").lower()
                        if fn_low in scope_idx:
                            b["roadmapScope"] = scope_idx[fn_low]
                        self._send_json({"item": b})
                        return
                fp = BOOK_DIR / f"{bid}.json"
                if not fp.is_file():
                    self._send_json({"item": None}, 404)
                    return
                self._send_json({"item": json.loads(fp.read_text(encoding="utf-8"))})
                return

            if path.startswith("/api/docs-pdf/"):
                bid = safe_id(path.removeprefix("/api/docs-pdf/"))
                cfg = CONFIG.load_effective()
                _, id_to_path = scan_documents_library(DATA_DIR, BOOK_DIR, set(), cfg.get("documentsDir", ""))
                fp = id_to_path.get(bid)
                if not fp or not fp.is_file():
                    self._send_json({"error": "Document PDF not found"}, 404)
                    return
                self._send_bytes(fp.read_bytes(), "application/pdf")
                return

            if path.startswith("/api/store/book-pdf/"):
                bid = safe_id(path.removeprefix("/api/store/book-pdf/"))
                fp = BOOK_DIR / f"{bid}.pdf"
                if not fp.is_file():
                    self._send_json({"error": "PDF not found"}, 404)
                    return
                self._send_bytes(fp.read_bytes(), "application/pdf")
                return

            if path == "/api/weather":
                qs = parse_qs(parsed.query)
                force = (qs.get("force") or ["0"])[0] == "1"
                self._send_json(fetch_weather(force=force))
                return

            if path == "/api/schedule/today":
                self._send_json(parse_today_schedule())
                return

            if path == "/api/jobs":
                self._send_json({"jobs": JOBS.list_jobs()})
                return

            if path.startswith("/api/jobs/"):
                jid = safe_id(path.removeprefix("/api/jobs/"))
                j = JOBS.get_job(jid)
                if not j:
                    self._send_json({"error": "Job not found"}, 404)
                    return
                self._send_json(j)
                return

            if path == "/api/spotify/auth":
                qs = parse_qs(parsed.query)
                host = (self.headers.get("Host") or "127.0.0.1:8765").replace("localhost:", "127.0.0.1:")
                redirect_uri = f"http://{host}/api/spotify/callback"
                cid = (qs.get("client_id") or [None])[0] or CONFIG.load_effective().get("spotifyClientId") or None
                if not cid and not SPOTIFY.client_id():
                    self._send_json(
                        {"error": "Spotify Client ID not configured. Add your Spotify Developer App Client ID in ⚙️ Settings."},
                        400,
                    )
                    return
                auth_url = SPOTIFY.start_auth(redirect_uri, client_id=cid)
                self.send_response(HTTPStatus.FOUND)
                self.send_header("Location", auth_url)
                self.end_headers()
                return

            if path == "/api/spotify/callback":
                qs = parse_qs(parsed.query)
                err = (qs.get("error") or [None])[0]
                code = (qs.get("code") or [None])[0]
                state = (qs.get("state") or [None])[0]
                if err or not code or not state:
                    msg = f"Spotify authorization failed: {err or 'missing code'}"
                    html_resp = f"<!doctype html><body style='background:#0a0e09;color:#f87171;font:600 15px monospace;padding:32px'>{msg}<br><br><a href='/' style='color:#a2cc5e'>← Back to Lecture Pad</a></body>"
                    self._send_bytes(html_resp.encode("utf-8"), "text/html; charset=utf-8", 400)
                    return
                SPOTIFY.handle_callback(code, state)
                html_resp = (
                    "<!doctype html><body style='background:#0a0e09;color:#a2cc5e;font:600 15px monospace;padding:32px'>"
                    "✓ Spotify connected! Returning to Lecture Pad…"
                    "<script>try{if(window.opener){window.opener.postMessage({type:'spotify_connected'},'*');window.close()}}catch(e){}"
                    "setTimeout(()=>location.href='/',600)</script></body>"
                )
                self._send_bytes(html_resp.encode("utf-8"), "text/html; charset=utf-8")
                return

            if path == "/api/spotify/state":
                self._send_json(SPOTIFY.get_state())
                return

            if path == "/api/spotify/playlists":
                self._send_json(SPOTIFY.get_playlists())
                return

            if path == "/api/spotify/queue":
                self._send_json(SPOTIFY.get_queue())
                return

            if path == "/api/spotify/search":
                qs = parse_qs(parsed.query)
                q = (qs.get("q") or [""])[0]
                self._send_json(SPOTIFY.search_tracks(q))
                return

            if path.startswith("/api/notes_cache/"):
                qs = parse_qs(parsed.query)
                persona = safe_id((qs.get("persona") or ["neutral"])[0])
                rest = [p for p in path.removeprefix("/api/notes_cache/").split("/") if p]
                if len(rest) == 1:
                    key = safe_id(rest[0])
                    kdir = NOTES_CACHE_DIR / key
                    pages = []
                    if kdir.is_dir():
                        pat = re.compile(rf"^p(\d+)_{re.escape(persona)}\.json$")
                        for f in kdir.iterdir():
                            m = pat.match(f.name)
                            if m:
                                pages.append(int(m.group(1)))
                    self._send_json({"pages": sorted(pages), "persona": persona})
                    return
                if len(rest) == 2:
                    key, pnum = safe_id(rest[0]), int(rest[1])
                    fp = NOTES_CACHE_DIR / key / f"p{pnum}_{persona}.json"
                    if not fp.is_file():
                        self._send_json({"cached": False})
                        return
                    data = json.loads(fp.read_text(encoding="utf-8"))
                    data["cached"] = True
                    self._send_json(data)
                    return
                self._send_json({"error": "bad notes_cache path"}, 400)
                return

            # Static asset fallback inside PAD_DIR
            rel = path.lstrip("/")
            cand = (PAD_DIR / rel).resolve()
            if PAD_DIR in cand.parents and cand.is_file():
                ctype = mimetypes.guess_type(str(cand))[0] or "application/octet-stream"
                self._send_bytes(cand.read_bytes(), ctype)
                return

            self._send_json({"error": "Not found"}, 404)
        except ValueError as ve:
            self._send_json({"error": str(ve)}, 400)
        except Exception as exc:
            self._send_json({"error": str(exc)}, 500)

    def do_PUT(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        try:
            raw = self._read_body()
            if path.startswith("/api/store/lectures/"):
                lid = safe_id(path.removeprefix("/api/store/lectures/"))
                obj = json.loads(raw.decode("utf-8"))
                atomic_write_json(LEC_DIR / f"{lid}.json", obj)
                self._send_json({"ok": True})
                return

            if path.startswith("/api/store/ink/"):
                rest = path.removeprefix("/api/store/ink/").split("/")
                if len(rest) != 2:
                    self._send_json({"error": "bad ink path"}, 400)
                    return
                oid, page_idx = safe_id(rest[0]), int(rest[1])
                obj = json.loads(raw.decode("utf-8"))
                atomic_write_json(INK_DIR / f"{oid}_p{page_idx}.json", obj)
                self._send_json({"ok": True})
                return

            if path == "/api/config":
                patch = json.loads(raw.decode("utf-8"))
                pub = CONFIG.save_update(patch)
                _WEATHER_CACHE["ts"] = 0.0
                _WEATHER_CACHE["data"] = None
                self._send_json({"ok": True, "config": pub})
                return

            if path == "/api/profile":
                obj = json.loads(raw.decode("utf-8"))
                if obj.get("reset"):
                    ACTIVE_PROFILE_FILE.unlink(missing_ok=True)
                else:
                    name = str(obj.get("name") or "imported_profile.md").strip()[:120]
                    content = str(obj.get("content") or "").strip()
                    if not content:
                        self._send_json({"error": "Profile content cannot be empty"}, 400)
                        return
                    atomic_write_json(ACTIVE_PROFILE_FILE, {"name": name, "content": content, "updated": int(time.time() * 1000)})
                prof_name, prof_text, is_custom = get_active_profile()
                self._send_json({"ok": True, "profileName": prof_name, "profile": prof_text, "isCustomProfile": is_custom})
                return

            if path.startswith("/api/store/books/"):
                bid = safe_id(path.removeprefix("/api/store/books/"))
                obj = json.loads(raw.decode("utf-8"))
                # Avoid duplicating 80KB studioRefText inside saved progress metadata
                obj_to_save = dict(obj)
                if obj_to_save.get("docBook"):
                    obj_to_save.pop("studioRefText", None)
                atomic_write_json(BOOK_DIR / f"{bid}.json", obj_to_save)
                self._send_json({"ok": True})
                return

            if path.startswith("/api/store/book-pdf/"):
                bid = safe_id(path.removeprefix("/api/store/book-pdf/"))
                atomic_write_bytes(BOOK_DIR / f"{bid}.pdf", raw)
                self._send_json({"ok": True, "size": len(raw)})
                return

            if path.startswith("/api/notes_cache/"):
                qs = parse_qs(parsed.query)
                persona = safe_id((qs.get("persona") or ["neutral"])[0])
                rest = [p for p in path.removeprefix("/api/notes_cache/").split("/") if p]
                if len(rest) != 2:
                    self._send_json({"error": "bad notes_cache path"}, 400)
                    return
                key, pnum = safe_id(rest[0]), int(rest[1])
                obj = json.loads(raw.decode("utf-8"))
                kdir = NOTES_CACHE_DIR / key
                kdir.mkdir(parents=True, exist_ok=True)
                obj["persona"] = persona
                obj["page"] = pnum
                obj["updatedAt"] = int(time.time() * 1000)
                atomic_write_json(kdir / f"p{pnum}_{persona}.json", obj)
                self._send_json({"ok": True})
                return

            self._send_json({"error": "Not found"}, 404)
        except ValueError as ve:
            self._send_json({"error": str(ve)}, 400)
        except Exception as exc:
            self._send_json({"error": str(exc)}, 500)

    def do_DELETE(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        try:
            if path.startswith("/api/store/lectures/"):
                lid = safe_id(path.removeprefix("/api/store/lectures/"))
                cfg = CONFIG.load_effective()
                if lid in discover_studios(cfg.get("studioDirs")):
                    add_hidden_id(lid)
                (LEC_DIR / f"{lid}.json").unlink(missing_ok=True)
                for p in INK_DIR.glob(f"{lid}_p*.json"):
                    p.unlink(missing_ok=True)
                self._send_json({"ok": True})
                return

            if path.startswith("/api/store/books/"):
                bid = safe_id(path.removeprefix("/api/store/books/"))
                if bid.startswith(("b_st_", "doc_")):
                    add_hidden_id(bid)
                (BOOK_DIR / f"{bid}.json").unlink(missing_ok=True)
                (BOOK_DIR / f"{bid}.pdf").unlink(missing_ok=True)
                for p in INK_DIR.glob(f"{bid}_p*.json"):
                    p.unlink(missing_ok=True)
                self._send_json({"ok": True})
                return

            if path.startswith("/api/notes_cache/"):
                qs = parse_qs(parsed.query)
                persona = safe_id((qs.get("persona") or ["neutral"])[0])
                rest = [p for p in path.removeprefix("/api/notes_cache/").split("/") if p]
                if len(rest) != 2:
                    self._send_json({"error": "bad notes_cache path"}, 400)
                    return
                key, pnum = safe_id(rest[0]), int(rest[1])
                (NOTES_CACHE_DIR / key / f"p{pnum}_{persona}.json").unlink(missing_ok=True)
                self._send_json({"ok": True})
                return

            if path.startswith("/api/jobs/"):
                jid = safe_id(path.removeprefix("/api/jobs/"))
                self._send_json(JOBS.dismiss_job(jid))
                return

            self._send_json({"error": "Not found"}, 404)
        except ValueError as ve:
            self._send_json({"error": str(ve)}, 400)
        except Exception as exc:
            self._send_json({"error": str(exc)}, 500)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/agents/check":
            try:
                provider = json.loads(self._read_body())["provider"]
                exe = CONFIG.load_effective()["resolvedAgyBin"] if provider == "agy" else None
                self._send_json(agent_cli.inspect_agent(provider, exe))
            except (ValueError, KeyError, TypeError) as exc:
                self._send_json({"error": str(exc)}, 400)
            return

        if path == "/api/jobs/generate":
            try:
                payload = json.loads(self._read_body().decode("utf-8"))
                job = JOBS.start_job(payload)
                self._send_json(job)
            except Exception as exc:
                self._send_json({"error": str(exc)}, 400)
            return

        if path.startswith("/api/jobs/") and path.endswith("/resume"):
            try:
                jid = safe_id(path.removeprefix("/api/jobs/").removesuffix("/resume"))
                j = JOBS.resume_job(jid)
                if not j:
                    self._send_json({"error": "Job not found"}, 404)
                    return
                self._send_json(j)
            except Exception as exc:
                self._send_json({"error": str(exc)}, 400)
            return

        if path.startswith("/api/jobs/") and path.endswith("/cancel"):
            try:
                jid = safe_id(path.removeprefix("/api/jobs/").removesuffix("/cancel"))
                self._send_json(JOBS.cancel_job(jid))
            except Exception as exc:
                self._send_json({"error": str(exc)}, 400)
            return

        if path == "/api/spotify/control":
            try:
                payload = json.loads(self._read_body().decode("utf-8"))
                action = str(payload.get("action") or "").strip()
                res = SPOTIFY.control(action, payload)
                self._send_json(res)
            except Exception as exc:
                self._send_json({"error": str(exc)}, 400)
            return

        if path == "/api/config":
            try:
                patch = json.loads(self._read_body().decode("utf-8"))
                pub = CONFIG.save_update(patch)
                _WEATHER_CACHE["ts"] = 0.0
                _WEATHER_CACHE["data"] = None
                self._send_json({"ok": True, "config": pub})
            except Exception as exc:
                self._send_json({"error": str(exc)}, 400)
            return

        if path == "/api/studios/resync":
            clear_hidden_ids()
            cfg = CONFIG.load_effective()
            studios = discover_studios(cfg.get("studioDirs"))
            self._send_json({"ok": True, "count": len(studios)})
            return

        if path == "/api/roadmap/check":
            try:
                payload = json.loads(self._read_body().decode("utf-8"))
                key = safe_id(str(payload.get("key") or ""))
                checked = bool(payload.get("checked"))
                save_local_check(ROADMAP_STATE_FILE, key, checked)
                self._send_json({"ok": True})
            except Exception as exc:
                self._send_json({"error": str(exc)}, 500)
            return

        if path == "/api/roadmap/sync-md":
            try:
                cfg = CONFIG.load_effective()
                rm_path = get_roadmap_path(cfg.get("roadmapPath", ""))
                if not rm_path:
                    self._send_json({"error": "No roadmap.md configured in ⚙️ Settings"}, 400)
                    return
                res = sync_checks_to_roadmap_file(rm_path, DATA_DIR, ROADMAP_STATE_FILE)
                ROADMAP_STATE_FILE.unlink(missing_ok=True)
                self._send_json({"ok": True, **res})
            except Exception as exc:
                self._send_json({"error": str(exc)}, 500)
            return

        if path == "/api/pedagogical-notes":
            try:
                payload = json.loads(self._read_body().decode("utf-8"))
                entry = str(payload.get("entry") or "").strip()
                if not entry:
                    self._send_json({"error": "Empty entry"}, 400)
                    return
                stamp = time.strftime("%Y-%m-%d %H:%M")
                title = str(payload.get("title") or "Lecture Retrospective").strip()
                block = f"\n## {stamp} — {title}\n{entry}\n"
                if not NOTES_FILE.exists():
                    NOTES_FILE.write_text(
                        "# Lecture Pad Retrospective Notes\n\nDistilled lessons from interactive Lecture Pad sessions.\n"
                        + block,
                        encoding="utf-8",
                    )
                else:
                    with open(NOTES_FILE, "a", encoding="utf-8") as f:
                        f.write(block)
                self._send_json({"ok": True, "path": str(NOTES_FILE)})
            except Exception as exc:
                self._send_json({"error": str(exc)}, 500)
            return

        if path == "/api/render-tikz":
            try:
                body = json.loads(self._read_body().decode("utf-8"))
                svg = render_tikz_to_svg(str(body.get("code") or ""))
                self._send_json({"ok": True, "svg": svg})
            except Exception as exc:
                self._send_json({"ok": False, "error": str(exc)}, 400)
            return

        if path == "/api/operator/state":
            try:
                payload = json.loads(self._read_body().decode("utf-8"))
                sess = load_operator_session()
                if payload.get("mode") in ("operator", "dev"):
                    sess["mode"] = payload["mode"]
                if isinstance(payload.get("model"), str) and payload["model"].strip():
                    sess["model"] = payload["model"].strip()
                if isinstance(payload.get("effort"), str):
                    sess["effort"] = payload["effort"].strip()
                if "open" in payload:
                    sess["open"] = bool(payload["open"])
                save_operator_session(sess)
                self._send_json({"ok": True, "session": sess})
            except Exception as exc:
                self._send_json({"error": str(exc)}, 500)
            return

        if path == "/api/operator/reset":
            try:
                sess = load_operator_session()
                old_cid = str(sess.get("convId") or "").strip()
                new_sess = _default_operator_session()
                new_sess["mode"] = sess.get("mode", "operator")
                new_sess["model"] = sess.get("model", "gemini-4-neon-medium")
                new_sess["effort"] = sess.get("effort", "medium")
                new_sess["open"] = bool(sess.get("open", True))
                save_operator_session(new_sess)
                if old_cid:
                    cleanup_agy_conversation_async(old_cid, None)
                self._send_json({"ok": True, "session": new_sess})
            except Exception as exc:
                self._send_json({"error": str(exc)}, 500)
            return

        if path == "/api/operator/chat":
            self._handle_operator_chat()
            return

        if path == "/api/sample":
            self._handle_sample()
            return

        self._send_json({"error": "Not found"}, 404)

    def _handle_sample(self) -> None:
        try:
            payload = json.loads(self._read_body().decode("utf-8"))
        except Exception as exc:
            self._send_json({"error": f"Invalid JSON request: {exc}"}, 400)
            return

        cfg = CONFIG.load_effective()
        prompt_body = format_input_turns(payload.get("input"))
        want_json = bool(payload.get("json"))
        mid, eff = resolve_model_and_effort(payload.get("model"), payload.get("effort"), cfg)
        raw_images = payload.get("images") or []
        resume_id = str(payload.get("resume_id") or "").strip()
        keep_conv = bool(payload.get("keep_conv"))

        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Accel-Buffering", "no")
        self.send_header("Connection", "close")
        self.close_connection = True
        self.end_headers()

        def write_event(ev_obj: dict) -> bool:
            try:
                line = (json.dumps(ev_obj, ensure_ascii=False) + "\n").encode("utf-8")
                self.wfile.write(line)
                self.wfile.flush()
                return True
            except (BrokenPipeError, ConnectionResetError, OSError):
                return False

        try:
            res = stream_completion(
                cfg=cfg,
                prompt=prompt_body,
                model=mid,
                effort=eff or "",
                want_json=want_json,
                images_data_urls=[str(x) for x in raw_images[:8]],
                resume_id=resume_id,
                keep_conv=keep_conv,
                isolated_cwd=ISOLATED_CWD,
                on_text=(None if want_json else (lambda txt: write_event({"type": "text", "text": txt}))),
                on_tool=(lambda name: write_event({"type": "tool", "name": name})),
            )
            out_text = (res.get("text") or "").strip()
            conv_id = res.get("convId") or ""

            if want_json:
                try:
                    parsed_json = extract_json_object(out_text)
                    write_event(
                        {
                            "type": "done",
                            "text": out_text,
                            "json": parsed_json,
                            "convId": conv_id,
                            "modelApplied": True,
                            "truncated": False,
                        }
                    )
                except Exception as jexc:
                    write_event(
                        {
                            "type": "error",
                            "code": "invalid_json",
                            "message": f"{jexc}: {out_text[:180]}",
                        }
                    )
                return

            write_event(
                {
                    "type": "done",
                    "text": out_text,
                    "convId": conv_id,
                    "modelApplied": True,
                    "truncated": False,
                }
            )
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as exc:
            msg = str(exc)
            if msg != "cancelled":
                code = "rate_limited" if ("429" in msg or "quota" in msg.lower() or "rate" in msg.lower()) else "llm_error"
                write_event({"type": "error", "code": code, "message": msg[:360]})

    def _handle_operator_chat(self) -> None:
        """Workspace `agy` Operator/Dev agent running in PAD_DIR with disk-persisted session."""
        proc: subprocess.Popen[str] | None = None
        cfg = CONFIG.load_effective()
        agy_bin = cfg.get("resolvedAgyBin") or ""
        if not agy_bin:
            self._send_json({"error": "Operator Drawer requires the Antigravity CLI (`agy`)."}, 400)
            return

        try:
            payload = json.loads(self._read_body().decode("utf-8"))
        except Exception as exc:
            self._send_json({"error": f"Invalid JSON request: {exc}"}, 400)
            return

        user_msg = str(payload.get("message") or "").strip()
        if not user_msg:
            self._send_json({"error": "Empty message"}, 400)
            return

        sess = load_operator_session()
        mode = payload.get("mode") if payload.get("mode") in ("operator", "dev") else sess.get("mode", "operator")
        req_model = str(payload.get("model") or sess.get("model") or "gemini-4-neon-medium")
        req_effort = str(payload.get("effort") or sess.get("effort") or "medium")
        mid, eff = resolve_model_and_effort(req_model, req_effort, cfg)
        ctx = payload.get("context") if isinstance(payload.get("context"), dict) else {}

        sess["mode"] = mode
        sess["model"] = req_model
        sess["effort"] = req_effort
        sess["open"] = True
        sess["messages"].append({"role": "user", "text": user_msg, "mode": mode, "ts": int(time.time() * 1000)})
        save_operator_session(sess)

        resume_id = str(sess.get("convId") or "").strip()
        conv_id = resume_id if (resume_id and re.fullmatch(r"[A-Za-z0-9_-]{8,80}", resume_id)) else ""

        mode_rule = (
            "PERMISSION MODE: 🟠 DEV MODE — You MAY read/edit Lecture Pad source code "
            "(`index.html`, `server.py`, `job_manager.py`, `static/*`, etc.). Always run `python3 -m py_compile` / `node --check` "
            "after code edits. Never kill the running `server.py` mid-response; tell the user if a refresh (`Ctrl+R`) "
            "or backend restart is needed."
            if mode == "dev"
            else "PERMISSION MODE: 🟢 CONTENT / OPERATOR MODE — You MAY read files, edit saved lectures "
            "in `data/lectures/`, draft blueprints, and call the local Lecture Pad HTTP API. Do NOT edit app source "
            "code (`index.html`, `server.py`, `job_manager.py`, `static/*`) unless the user switches to Dev Mode."
        )
        ctx_bits = []
        if ctx.get("view"):
            ctx_bits.append(f"View: {ctx['view']}")
        if ctx.get("lectureId"):
            ctx_bits.append(f"Active Lecture ID: {ctx['lectureId']}")
        if ctx.get("lectureTitle"):
            ctx_bits.append(f"Title: {str(ctx['lectureTitle'])[:90]}")
        if ctx.get("page"):
            ctx_bits.append(f"Active Page: {ctx['page']}/{ctx.get('totalPages', '?')}")
        ctx_line = " | ".join(ctx_bits) if ctx_bits else "View: Home"

        full_prompt = (
            f"[LECTURE PAD OPERATOR DRAWER | {ctx_line}]\n"
            f"{mode_rule}\n\n"
            f"USER REQUEST:\n{user_msg}"
        )

        cmd = [
            agy_bin,
            "--model",
            mid,
            "--dangerously-skip-permissions",
            "--output-format",
            "stream-json",
        ]
        if conv_id:
            cmd.extend(["--resume", conv_id])
        if eff in ("low", "medium", "high", "xhigh"):
            cmd.extend(["--effort", eff])
        cmd.extend(["--print", full_prompt])

        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Accel-Buffering", "no")
        self.send_header("Connection", "close")
        self.close_connection = True
        self.end_headers()

        client_alive = True

        def write_event(ev_obj: dict) -> bool:
            nonlocal client_alive
            if not client_alive:
                return False
            try:
                line = (json.dumps(ev_obj, ensure_ascii=False) + "\n").encode("utf-8")
                self.wfile.write(line)
                self.wfile.flush()
                return True
            except (BrokenPipeError, ConnectionResetError, OSError):
                client_alive = False
                return False

        env = os.environ.copy()
        env.pop("TELEGRAM_BOT_TOKEN", None)
        env.pop("ALLOWED_TELEGRAM_IDS", None)

        tools_used: list[str] = []
        try:
            proc = subprocess.Popen(
                cmd,
                cwd=PAD_DIR,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                bufsize=1,
                env=env,
            )

            active_resp_step: int | None = None
            step_text = ""
            final_text: str | None = None
            saw_error: str | None = None

            assert proc.stdout is not None
            for raw_line in proc.stdout:
                line = raw_line.strip()
                if not line.startswith("{"):
                    continue
                try:
                    ev = json.loads(line)
                except Exception:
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
                        tname = str(su.get("tool_name") or "tool")
                        if not tools_used or tools_used[-1] != tname:
                            tools_used.append(tname)
                        write_event({"type": "tool", "name": tname})
                    elif stype == "agent_response":
                        if active_resp_step != sidx:
                            active_resp_step = sidx
                            step_text = ""
                        delta = su.get("text_delta") or ""
                        if delta:
                            step_text += delta
                            write_event({"type": "text", "text": step_text})
                elif etype == "result":
                    res = ev.get("result") or {}
                    conv_id = res.get("conversation_id") or conv_id
                    if res.get("status") == "SUCCESS":
                        final_text = res.get("response")
                    else:
                        saw_error = str(res.get("error") or res.get("response") or f"agy status: {res.get('status')}")

            ret = proc.wait(timeout=15)
            stderr_out = (proc.stderr.read() if proc.stderr else "").strip()
            out_text = (final_text if final_text is not None else step_text).strip()

            if (ret != 0 or saw_error) and not out_text:
                msg = saw_error or stderr_out or f"agy exited with code {ret}"
                # If resume failed, clear stale convId so next turn starts fresh cleanly
                if resume_id and ("conversation" in msg.lower() or "not found" in msg.lower()):
                    s2 = load_operator_session()
                    s2["convId"] = ""
                    save_operator_session(s2)
                write_event({"type": "error", "message": msg[:300]})
                return

            # Persist assistant reply + convId immediately so Ctrl+R NEVER loses the conversation!
            s2 = load_operator_session()
            if conv_id:
                s2["convId"] = conv_id
            s2["messages"].append(
                {
                    "role": "assistant",
                    "text": out_text,
                    "tools": tools_used[:12],
                    "mode": mode,
                    "ts": int(time.time() * 1000),
                }
            )
            save_operator_session(s2)

            write_event(
                {
                    "type": "done",
                    "text": out_text,
                    "convId": conv_id or "",
                    "tools": tools_used[:12],
                    "mutated": any(t in ("write_file", "edit_file", "run_command") for t in tools_used),
                }
            )
        except Exception as exc:
            write_event({"type": "error", "message": str(exc)[:300]})
        finally:
            if proc and proc.poll() is None:
                try:
                    proc.terminate()
                    proc.wait(timeout=3)
                except Exception:
                    try:
                        proc.kill()
                    except Exception:
                        pass


def create_server(host: str, port: int) -> ThreadingHTTPServer:
    # Bind first so a second instance cannot start recovering jobs on a busy port.
    httpd = ThreadingHTTPServer((host, port), LecturePadHandler)
    try:
        ensure_dirs()
        JOBS.recover_interrupted(auto_resume=True)
    except Exception:
        httpd.server_close()
        raise
    return httpd


def main() -> None:
    parser = argparse.ArgumentParser(description="Local backend server for Lecture Pad")
    parser.add_argument("--host", default="127.0.0.1", help="Bind address (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8765, help="Port (default: 8765)")
    args = parser.parse_args()

    httpd = create_server(args.host, args.port)
    pub = CONFIG.public_view()
    if pub["ready"]:
        print(f"🤖 AI Backend: {pub['statusDetail']}", flush=True)
    else:
        print(f"⚠️  {pub['statusDetail']}", file=sys.stderr)

    url = f"http://{args.host}:{httpd.server_port}"
    print(f"🎓 {pub['appName']} running at: {url}", flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down Lecture Pad server.")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
