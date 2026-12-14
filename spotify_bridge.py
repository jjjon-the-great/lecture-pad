#!/usr/bin/env python3
"""
lecture_pad/spotify_bridge.py
Pure-stdlib Spotify Web API (OAuth 2.0 PKCE + Spotify Connect) bridge for Lecture Pad.
Allows controlling Spotify on your mobile phone, laptop, or any Spotify Connect device
directly from the local Lecture Pad statusline.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import secrets
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

DEFAULT_CLIENT_ID = os.environ.get("SPOTIFY_CLIENT_ID", "").strip()
SCOPES = " ".join([
    "user-read-playback-state",
    "user-modify-playback-state",
    "user-read-currently-playing",
    "playlist-read-private",
    "playlist-read-collaborative",
])

_PENDING_PKCE: dict[str, dict] = {}


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


class SpotifyBridge:
    def __init__(self, auth_file: Path, default_client_id: str = DEFAULT_CLIENT_ID):
        self.auth_file = auth_file
        self.default_client_id = default_client_id
        self.removed_uris: list[str] = []  # one-shot auto-skip list for queue removal

    def _load(self) -> dict:
        if self.auth_file.is_file():
            try:
                data = json.loads(self.auth_file.read_text(encoding="utf-8"))
                if not data.get("client_id"):
                    data["client_id"] = self.default_client_id
                return data
            except Exception:
                pass
        return {"client_id": self.default_client_id}

    def _save(self, data: dict) -> None:
        self.auth_file.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.auth_file.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
        try:
            os.chmod(tmp, 0o600)
        except OSError:
            pass
        tmp.replace(self.auth_file)

    def client_id(self) -> str:
        return self._load().get("client_id") or self.default_client_id

    def is_connected(self) -> bool:
        d = self._load()
        return bool(d.get("refresh_token") or d.get("access_token"))

    def start_auth(self, redirect_uri: str, client_id: str | None = None) -> str:
        d = self._load()
        cid = (client_id or d.get("client_id") or self.default_client_id).strip()
        if cid:
            d["client_id"] = cid
            self._save(d)
        verifier = _b64url(secrets.token_bytes(64))
        challenge = _b64url(hashlib.sha256(verifier.encode("ascii")).digest())
        state = _b64url(secrets.token_bytes(16))
        _PENDING_PKCE[state] = {
            "verifier": verifier,
            "redirect_uri": redirect_uri,
            "client_id": cid,
            "ts": time.time(),
        }
        # Prune stale pending states
        cutoff = time.time() - 900
        for k in [k for k, v in _PENDING_PKCE.items() if v.get("ts", 0) < cutoff]:
            _PENDING_PKCE.pop(k, None)

        params = urllib.parse.urlencode({
            "response_type": "code",
            "client_id": cid,
            "scope": SCOPES,
            "redirect_uri": redirect_uri,
            "state": state,
            "code_challenge_method": "S256",
            "code_challenge": challenge,
        })
        return f"https://accounts.spotify.com/authorize?{params}"

    def _token_request(self, form: dict) -> dict:
        body = urllib.parse.urlencode(form).encode("utf-8")
        req = urllib.request.Request(
            "https://accounts.spotify.com/api/token",
            data=body,
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"Spotify token error ({e.code}): {err_body}") from e

    def handle_callback(self, code: str, state: str) -> dict:
        pend = _PENDING_PKCE.pop(state, None)
        if not pend:
            raise RuntimeError("Invalid or expired OAuth state. Please click Connect Spotify again.")
        tok = self._token_request({
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": pend["redirect_uri"],
            "client_id": pend["client_id"],
            "code_verifier": pend["verifier"],
        })
        d = self._load()
        d["client_id"] = pend["client_id"]
        d["access_token"] = tok["access_token"]
        if tok.get("refresh_token"):
            d["refresh_token"] = tok["refresh_token"]
        d["expires_at"] = time.time() + int(tok.get("expires_in", 3600))
        self._save(d)
        return {"ok": True}

    def get_access_token(self) -> str:
        d = self._load()
        tok = d.get("access_token")
        if tok and time.time() < float(d.get("expires_at", 0)) - 60:
            return tok
        rt = d.get("refresh_token")
        if not rt:
            raise RuntimeError("Spotify not connected")
        res = self._token_request({
            "grant_type": "refresh_token",
            "refresh_token": rt,
            "client_id": self.client_id(),
        })
        d["access_token"] = res["access_token"]
        if res.get("refresh_token"):
            d["refresh_token"] = res["refresh_token"]
        d["expires_at"] = time.time() + int(res.get("expires_in", 3600))
        self._save(d)
        return d["access_token"]

    def api(self, method: str, endpoint: str, body: dict | None = None) -> tuple[int, dict | None]:
        token = self.get_access_token()
        url = f"https://api.spotify.com/v1{endpoint}"
        data = json.dumps(body).encode("utf-8") if body is not None else (b"" if method in ("PUT", "POST") else None)
        headers = {"Authorization": f"Bearer {token}"}
        if body is not None:
            headers["Content-Type"] = "application/json"
        elif data is not None:
            headers["Content-Length"] = "0"
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=8) as resp:
                raw = resp.read()
                if not raw:
                    return resp.status, None
                try:
                    return resp.status, json.loads(raw.decode("utf-8"))
                except Exception:
                    return resp.status, None
        except urllib.error.HTTPError as e:
            err_txt = e.read().decode("utf-8", errors="replace")
            try:
                err_obj = json.loads(err_txt)
                msg = err_obj.get("error", {}).get("message") or err_txt
            except Exception:
                msg = err_txt
            raise RuntimeError(f"Spotify API {e.code}: {msg}") from e

    def get_state(self) -> dict:
        if not self.is_connected():
            return {"connected": False, "clientId": self.client_id()}
        try:
            _, player = self.api("GET", "/me/player")
            _, dev_res = self.api("GET", "/me/player/devices")
            devices = [
                {
                    "id": dv.get("id"),
                    "name": dv.get("name"),
                    "type": dv.get("type"),
                    "active": bool(dv.get("is_active")),
                    "volume": dv.get("volume_percent"),
                    "supportsVolume": bool(dv.get("supports_volume", True)),
                }
                for dv in (dev_res or {}).get("devices", [])
                if dv.get("id")
            ]
            if not player:
                return {
                    "connected": True,
                    "playing": False,
                    "track": "",
                    "artists": "",
                    "album": "",
                    "device": next((dv for dv in devices if dv["active"]), None),
                    "devices": devices,
                }
            item = player.get("item") or {}
            dv = player.get("device") or {}
            cur_uri = item.get("uri") or ""
            # Auto-skip one-shot removed queue tracks if playback just landed on one
            if cur_uri and cur_uri in self.removed_uris and player.get("is_playing"):
                self.removed_uris.remove(cur_uri)
                try:
                    dq = f"?device_id={urllib.parse.quote(dv['id'])}" if dv.get("id") else ""
                    self.api("POST", f"/me/player/next{dq}")
                    time.sleep(0.25)
                    _, player = self.api("GET", "/me/player")
                    item = (player or {}).get("item") or item
                    dv = (player or {}).get("device") or dv
                except Exception:
                    pass
            imgs = (item.get("album") or {}).get("images") or []
            art_thumb = imgs[-1].get("url", "") if imgs else ""
            art_large = imgs[0].get("url", "") if imgs else ""
            return {
                "connected": True,
                "playing": bool(player.get("is_playing")),
                "track": item.get("name") or "",
                "artists": ", ".join(a.get("name", "") for a in item.get("artists", []) if a.get("name")),
                "album": (item.get("album") or {}).get("name") or "",
                "art": art_thumb,
                "artLarge": art_large,
                "contextUri": (player.get("context") or {}).get("uri") or "",
                "progressMs": player.get("progress_ms") or 0,
                "durationMs": item.get("duration_ms") or 0,
                "device": {
                    "id": dv.get("id"),
                    "name": dv.get("name"),
                    "type": dv.get("type"),
                    "volume": dv.get("volume_percent"),
                    "supportsVolume": bool(dv.get("supports_volume", True)),
                } if dv.get("id") else None,
                "devices": devices,
            }
        except Exception as exc:
            return {"connected": True, "error": str(exc), "devices": []}

    def get_playlists(self) -> dict:
        if not self.is_connected():
            return {"connected": False, "items": []}
        _, res = self.api("GET", "/me/playlists?limit=40")
        items = [
            {
                "id": p.get("id"),
                "name": (p.get("name") or "Untitled").strip(),
                "uri": p.get("uri"),
                "tracks": ((p.get("tracks") or p.get("items") or {}).get("total") or 0),
            }
            for p in (res or {}).get("items", [])
            if p and p.get("uri")
        ]
        return {"connected": True, "items": items}

    def get_queue(self) -> dict:
        if not self.is_connected():
            return {"connected": False, "queue": []}
        _, res = self.api("GET", "/me/player/queue")
        def fmt_track(t: dict | None) -> dict | None:
            if not t or not t.get("uri"):
                return None
            imgs = (t.get("album") or {}).get("images") or []
            return {
                "name": t.get("name") or "Unknown",
                "artists": ", ".join(a.get("name", "") for a in (t.get("artists") or []) if a.get("name")),
                "uri": t.get("uri"),
                "art": imgs[-1].get("url", "") if imgs else "",
                "durationMs": t.get("duration_ms") or 0,
            }
        q_raw = (res or {}).get("queue") or []
        q_items = []
        skip_budget = list(self.removed_uris)
        for t in q_raw[:30]:
            ft = fmt_track(t)
            if not ft:
                continue
            if ft["uri"] in skip_budget:
                skip_budget.remove(ft["uri"])
                continue
            q_items.append(ft)
        return {"connected": True, "current": fmt_track((res or {}).get("currently_playing")), "queue": q_items[:25], "removedCount": len(self.removed_uris)}

    def search_tracks(self, query: str) -> dict:
        if not self.is_connected():
            return {"connected": False, "items": []}
        q = (query or "").strip()
        if not q:
            return {"connected": True, "items": []}
        qs = urllib.parse.urlencode({"q": q, "type": "track", "limit": 8})
        _, res = self.api("GET", f"/search?{qs}")
        tracks = ((res or {}).get("tracks") or {}).get("items") or []
        items = []
        for t in tracks:
            if not t or not t.get("uri"):
                continue
            imgs = (t.get("album") or {}).get("images") or []
            items.append({
                "name": t.get("name") or "Unknown",
                "artists": ", ".join(a.get("name", "") for a in (t.get("artists") or []) if a.get("name")),
                "album": (t.get("album") or {}).get("name") or "",
                "uri": t.get("uri"),
                "art": imgs[-1].get("url", "") if imgs else "",
            })
        return {"connected": True, "items": items}

    def disconnect(self) -> dict:
        d = self._load()
        self._save({"client_id": d.get("client_id") or self.default_client_id})
        return {"ok": True, "connected": False}

    def control(self, action: str, payload: dict) -> dict:
        if action == "disconnect":
            return self.disconnect()
        if not self.is_connected():
            raise RuntimeError("Spotify not connected")
        device_id = (payload.get("device_id") or "").strip()
        if not device_id and action in ("play", "pause", "toggle", "next", "previous", "volume"):
            try:
                _, dev_res = self.api("GET", "/me/player/devices")
                devs = (dev_res or {}).get("devices") or []
                act_dev = next((d for d in devs if d.get("is_active") and d.get("id")), None)
                first_dev = next((d for d in devs if d.get("id")), None)
                chosen = act_dev or first_dev
                if chosen:
                    device_id = chosen["id"]
            except Exception:
                pass
        dq = f"?device_id={urllib.parse.quote(device_id)}" if device_id else ""

        if action == "toggle":
            st = self.get_state()
            action = "pause" if st.get("playing") else "play"

        if action == "play":
            body = None
            if payload.get("uri"):
                body = {"context_uri": payload["uri"], "position_ms": 0}
            try:
                self.api("PUT", f"/me/player/play{dq}", body)
            except RuntimeError as exc:
                # If Spotify says device isn't active yet, transfer to it first then play
                if device_id and ("404" in str(exc) or "NO_ACTIVE_DEVICE" in str(exc).upper() or "not found" in str(exc).lower()):
                    self.api("PUT", "/me/player", {"device_ids": [device_id], "play": False})
                    time.sleep(0.3)
                    self.api("PUT", f"/me/player/play{dq}", body)
                else:
                    raise
        elif action == "pause":
            self.api("PUT", f"/me/player/pause{dq}")
        elif action == "next":
            self.api("POST", f"/me/player/next{dq}")
        elif action == "previous":
            self.api("POST", f"/me/player/previous{dq}")
        elif action == "volume":
            pct = max(0, min(100, int(payload.get("percent", 50))))
            sep = "&" if dq else "?"
            self.api("PUT", f"/me/player/volume{dq}{sep}volume_percent={pct}")
        elif action == "transfer":
            if not device_id:
                raise RuntimeError("Missing device_id")
            self.api("PUT", "/me/player", {"device_ids": [device_id], "play": bool(payload.get("play", True))})
        elif action == "queue":
            uri = (payload.get("uri") or "").strip()
            if not uri:
                raise RuntimeError("Missing track uri")
            sep = "&" if dq else "?"
            self.api("POST", f"/me/player/queue{dq}{sep}uri={urllib.parse.quote(uri)}")
        elif action == "play_track":
            uri = (payload.get("uri") or "").strip()
            if not uri:
                raise RuntimeError("Missing track uri")
            self.api("PUT", f"/me/player/play{dq}", {"uris": [uri], "position_ms": 0})
        elif action == "skip_to":
            steps = max(1, min(10, int(payload.get("steps", 1))))
            for _ in range(steps):
                self.api("POST", f"/me/player/next{dq}")
                if steps > 1:
                    time.sleep(0.15)
        elif action == "remove_queue":
            uri = (payload.get("uri") or "").strip()
            if not uri:
                raise RuntimeError("Missing track uri")
            self.removed_uris.append(uri)
            return {"ok": True, "removedCount": len(self.removed_uris)}
        elif action == "clear_removed":
            self.removed_uris.clear()
            return {"ok": True, "removedCount": 0}
        else:
            raise ValueError(f"Unknown spotify action: {action}")
        return {"ok": True}
