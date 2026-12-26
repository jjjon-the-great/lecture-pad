#!/usr/bin/env python3
"""
config.py — Unified local configuration manager for Lecture Pad.

Reads defaults, optional `data/config.json` (gitignored, 0600 permissions),
and environment variable overrides.
"""

from __future__ import annotations

import agent_cli
import json
import os
import shutil
import threading
from pathlib import Path
from typing import Any

_LOCK = threading.RLock()

AGY_MODELS: list[list[str]] = [
    ["gemini-4-carbon-high", "Gemini 4 Carbon · High (Deep Reasoning)", "complex"],
    ["gemini-4-carbon-medium", "Gemini 4 Carbon · Medium (Balanced)", "default"],
    ["gemini-4-carbon-low", "Gemini 4 Carbon · Low (Fast)", "quick"],
    ["gemini-4-neon-xhigh", "Gemini 4 Neon · XHigh (Max Thinking)", "complex"],
    ["gemini-4-neon-high", "Gemini 4 Neon · High (Strong & Fast)", "complex"],
    ["gemini-4-neon-medium", "Gemini 4 Neon · Medium (Snappy)", "default"],
    ["gemini-4-neon-low", "Gemini 4 Neon · Low (Instant)", "quick"],
    ["claude-opus-5-5-high", "Claude Opus 5.5 · High (Deep)", "complex"],
    ["claude-opus-5-5-medium", "Claude Opus 5.5 · Medium (Balanced)", "default"],
    ["claude-sonnet-5-5-medium", "Claude Sonnet 5.5 · Medium (Snappy)", "default"],
    ["claude-sonnet-5-5-low", "Claude Sonnet 5.5 · Low (Fast)", "quick"],
]

PROVIDERS = ("auto", "agy", *agent_cli.NAMES)


def default_config() -> dict[str, Any]:
    return {
        "appName": "Lecture Pad",
        "provider": "auto",
        "modelProfiles": {},
        "agyBin": "",
        "defaultModel": "",
        "customModels": [],
        "discoveredModels": [],
        "documentsDir": "",
        "studioDirs": [],
        "roadmapPath": "",
        "pedagogicalMemoryPath": "",
        "scheduleDir": "",
        "spotifyClientId": "",
        "weather": {
            "enabled": False,
            "city": "",
            "lat": None,
            "lon": None,
        },
        "operatorEnabled": True,
    }


def resolve_agy_bin(configured: str = "") -> str:
    candidates = [
        os.environ.get("AGY_BIN", "").strip(),
        (configured or "").strip(),
        shutil.which("agy") or "",
        str(Path.home() / ".local" / "bin" / "agy"),
    ]
    for c in candidates:
        if not c:
            continue
        p = Path(c).expanduser()
        if p.is_file() and os.access(p, os.X_OK):
            return str(p)
    return ""


class ConfigStore:
    def __init__(self, config_file: Path):
        self.config_file = config_file

    def load_raw(self) -> dict[str, Any]:
        with _LOCK:
            cfg = default_config()
            if self.config_file.is_file():
                try:
                    disk = json.loads(self.config_file.read_text(encoding="utf-8"))
                    if isinstance(disk, dict):
                        for k, v in disk.items():
                            if k == "weather" and isinstance(v, dict):
                                cfg["weather"].update(v)
                            elif k in cfg:
                                cfg[k] = v
                except Exception:
                    pass
            cfg["modelProfiles"] = {k: v for k, v in cfg["modelProfiles"].items() if k in PROVIDERS}
            if cfg["provider"] not in PROVIDERS:
                cfg.update(provider="none", defaultModel="", customModels=[], discoveredModels=[])
            return cfg

    def load_effective(self) -> dict[str, Any]:
        cfg = self.load_raw()
        # Environment variable overrides (non-empty wins when config value is blank,
        # or always for explicit LECTURE_* vars)
        if os.environ.get("LECTURE_APP_NAME"):
            cfg["appName"] = os.environ["LECTURE_APP_NAME"].strip()
        cfg["configuredProvider"] = cfg["provider"]
        default_provider = os.environ.get("LECTURE_PROVIDER", "").strip().lower() or "auto"
        if cfg["provider"] == "auto":
            cfg["provider"] = default_provider
        if os.environ.get("LECTURE_DOCUMENTS_DIR") and not cfg["documentsDir"]:
            cfg["documentsDir"] = os.environ["LECTURE_DOCUMENTS_DIR"].strip()
        if os.environ.get("LECTURE_ROADMAP_MD") and not cfg["roadmapPath"]:
            cfg["roadmapPath"] = os.environ["LECTURE_ROADMAP_MD"].strip()
        if os.environ.get("LECTURE_PEDAGOGICAL_MEMORY_MD") and not cfg["pedagogicalMemoryPath"]:
            cfg["pedagogicalMemoryPath"] = os.environ["LECTURE_PEDAGOGICAL_MEMORY_MD"].strip()
        if os.environ.get("LECTURE_SCHEDULE_DIR") and not cfg["scheduleDir"]:
            cfg["scheduleDir"] = os.environ["LECTURE_SCHEDULE_DIR"].strip()
        if os.environ.get("SPOTIFY_CLIENT_ID") and not cfg["spotifyClientId"]:
            cfg["spotifyClientId"] = os.environ["SPOTIFY_CLIENT_ID"].strip()
        if os.environ.get("LECTURE_STUDIO_DIRS") and not cfg["studioDirs"]:
            cfg["studioDirs"] = [
                s.strip() for s in os.environ["LECTURE_STUDIO_DIRS"].split(os.pathsep) if s.strip()
            ]

        cfg["resolvedAgyBin"] = resolve_agy_bin(cfg.get("agyBin", ""))
        cfg["serverDefault"] = self._detect_provider({**cfg, "provider": default_provider})
        cfg["activeProvider"] = self._detect_provider(cfg)
        return cfg

    def _detect_provider(self, cfg: dict[str, Any]) -> str:
        prov = (cfg.get("provider") or "auto").strip().lower()
        if prov == "auto":
            return "agy" if cfg.get("resolvedAgyBin") else "none"
        # Never redirect a retired backend's requests to another account.
        return prov if prov in PROVIDERS else "none"

    def is_ready(self, cfg: dict[str, Any] | None = None) -> tuple[bool, str]:
        c = cfg or self.load_effective()
        prov = c["activeProvider"]
        if prov in agent_cli.NAMES:
            label = agent_cli.NAMES[prov]
            if shutil.which(prov):
                return True, f"{label} installed · uses CLI account"
            return False, f"{label} missing. Install {prov} and add it to PATH."
        if prov == "agy":
            if c.get("resolvedAgyBin"):
                return True, f"Antigravity CLI ({c['resolvedAgyBin']})"
            return False, "Antigravity CLI (`agy`) not found. Install agy or choose another agent in Settings."
        return False, "Open Settings and choose an installed AI agent."

    def models_for_provider(self, cfg: dict[str, Any] | None = None) -> list[list[str]]:
        c = cfg or self.load_effective()
        prov = c["activeProvider"]
        if prov in agent_cli.NAMES:
            base = [[agent_cli.DEFAULT, agent_cli.NAMES[prov] + " · CLI default", "default"]]
            if prov == "claude":
                base += [["sonnet", "Sonnet", "default"], ["opus", "Opus", "complex"], ["haiku", "Haiku", "quick"]]
        elif prov == "agy":
            base = [list(m) for m in AGY_MODELS]
        else:
            return []

        seen = {m[0] for m in base}
        for mid in c.get("discoveredModels", []):
            if mid and mid not in seen:
                base.append([mid, mid, "default"])
                seen.add(mid)
        custom = c.get("customModels") or []
        for item in custom:
            if isinstance(item, str) and item.strip() and item.strip() not in seen:
                mid = item.strip()
                base.insert(0, [mid, f"{mid} (Custom)", "default"])
                seen.add(mid)
            elif isinstance(item, list) and len(item) >= 1 and str(item[0]).strip() not in seen:
                mid = str(item[0]).strip()
                lbl = str(item[1]).strip() if len(item) >= 2 else mid
                tier = str(item[2]).strip() if len(item) >= 3 else "default"
                base.insert(0, [mid, lbl, tier])
                seen.add(mid)

        dm = (c.get("defaultModel") or "").strip()
        if dm and dm not in seen:
            base.insert(0, [dm, f"{dm} (Default)", "default"])
        return base

    def default_model_id(self, cfg: dict[str, Any] | None = None) -> str:
        c = cfg or self.load_effective()
        dm = (c.get("defaultModel") or "").strip()
        if dm:
            return dm
        models = self.models_for_provider(c)
        for m in models:
            if len(m) >= 3 and m[2] == "default":
                return m[0]
        return models[0][0] if models else ""

    def save_update(self, patch: dict[str, Any]) -> dict[str, Any]:
        if "provider" in patch and patch["provider"] not in PROVIDERS:
            raise ValueError("Choose a supported agent in Settings.")
        with _LOCK:
            cfg = self.load_raw()

            # Keep existing single-provider configs working. Restore model preferences
            # on a switch, then apply any explicit edits to the new provider.
            profiles = cfg["modelProfiles"]
            fields = ("defaultModel", "customModels", "discoveredModels")
            if patch.get("provider", cfg["provider"]) != cfg["provider"]:
                if cfg["provider"] in PROVIDERS:
                    profiles[cfg["provider"]] = {key: cfg[key] for key in fields}
                target = profiles.get(patch["provider"], {})
                for key in fields:
                    cfg[key] = target.get(key, default_config()[key])
            for k, v in (patch or {}).items():
                if k == "modelProfiles":
                    continue
                if k == "discoveredModels":
                    if isinstance(v, list):
                        cfg[k] = [m for m in v if isinstance(m, str) and 0 < len(m) < 128][:250]
                    continue
                if k not in cfg:
                    continue
                if k == "weather" and isinstance(v, dict):
                    cfg["weather"]["enabled"] = bool(v.get("enabled", False))
                    cfg["weather"]["city"] = str(v.get("city") or "").strip()
                    lat = v.get("lat")
                    lon = v.get("lon")
                    try:
                        cfg["weather"]["lat"] = float(lat) if lat not in (None, "") else None
                        cfg["weather"]["lon"] = float(lon) if lon not in (None, "") else None
                    except (TypeError, ValueError):
                        cfg["weather"]["lat"] = None
                        cfg["weather"]["lon"] = None
                elif k == "studioDirs":
                    if isinstance(v, str):
                        cfg[k] = [s.strip() for s in v.splitlines() if s.strip()]
                    elif isinstance(v, list):
                        cfg[k] = [str(s).strip() for s in v if str(s).strip()]
                elif k == "customModels":
                    if isinstance(v, str):
                        cfg[k] = [s.strip() for s in v.replace(",", "\n").splitlines() if s.strip()]
                    elif isinstance(v, list):
                        cfg[k] = v
                elif k == "operatorEnabled":
                    cfg[k] = bool(v)
                else:
                    cfg[k] = str(v or "").strip()

            self.config_file.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.config_file.with_suffix(".json.tmp")
            tmp.write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8")
            try:
                os.chmod(tmp, 0o600)
            except OSError:
                pass
            os.replace(tmp, self.config_file)
        return self.public_view()

    def public_view(self) -> dict[str, Any]:
        c = self.load_effective()
        ready, detail = self.is_ready(c)
        return {
            "appName": c["appName"] or "Lecture Pad",
            "provider": c["provider"],
            "configuredProvider": c["configuredProvider"],
            "serverDefault": c["serverDefault"],
            "activeProvider": c["activeProvider"],
            "ready": ready,
            "statusDetail": detail,
            "agyBin": c["agyBin"],
            "resolvedAgyBin": c["resolvedAgyBin"],
            "hasAgy": bool(c["resolvedAgyBin"]),
            "operatorModels": AGY_MODELS,
            "defaultModel": c["defaultModel"],
            "customModels": c["customModels"],
            "discoveredModels": c["discoveredModels"],
            "modelProfiles": c["modelProfiles"],
            "installed": {p: bool(shutil.which(p)) for p in agent_cli.NAMES},
            "models": self.models_for_provider(c),
            "documentsDir": c["documentsDir"],
            "studioDirs": c["studioDirs"],
            "roadmapPath": c["roadmapPath"],
            "pedagogicalMemoryPath": c["pedagogicalMemoryPath"],
            "scheduleDir": c["scheduleDir"],
            "spotifyClientId": c["spotifyClientId"],
            "weather": c["weather"],
            "operatorEnabled": bool(c["operatorEnabled"]) and bool(c["resolvedAgyBin"]),
        }
