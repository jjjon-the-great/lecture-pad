#!/usr/bin/env python3
"""
lecture_pad/job_manager.py
Semi-persistent background lecture generation job runner with disk checkpoints
and crash recovery.

Lifecycle per job (stored atomically in `lecture_pad/data/jobs/<job_id>.json`):
  1. `queued` / `running` (stage: `syllabus`) -> uses the selected provider to compose syllabus JSON
  2. Immediately persists the lecture stub (outline, rosetta, conventions, refNotes)
     to `lecture_pad/data/lectures/<lecture_id>.json` so syllabus work is NEVER lost
  3. `running` (stage: `page1`) -> uses the selected provider to author Page 1, periodically
     checkpointing partial text to disk
  4. Saves completed Page 1 into `data/lectures/<lecture_id>.json`, marks `done`
  5. If the server crashes/restarts mid-job, `recover_interrupted()` marks stale
     `running` jobs as `interrupted` and can auto-resume from the last completed
     stage (e.g. skipping syllabus if already saved!).
"""

from __future__ import annotations

import base64
import json
import re
import shutil
import subprocess
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Callable

from llm_backend import stream_completion


def _atomic_write_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(path)


def _try_json_loads(s: str) -> dict | None:
    try:
        obj = json.loads(s)
        if isinstance(obj, dict):
            return obj
    except Exception:
        pass
    # Repair unescaped LaTeX backslashes like \(, \mathcal, \otimes, \to inside JSON strings
    try:
        repaired = re.sub(r'\\(?!["\\/bfnrtu])', r'\\\\', s)
        obj = json.loads(repaired)
        if isinstance(obj, dict):
            return obj
    except Exception:
        pass
    return None


def _extract_json_obj(text: str) -> dict | None:
    s = (text or "").strip()
    if not s:
        return None
    s = re.sub(r"^```(?:json)?\s*", "", s, flags=re.I)
    s = re.sub(r"\s*```\s*$", "", s)
    obj = _try_json_loads(s)
    if obj:
        return obj
    i = s.find("{")
    j = s.rfind("}")
    if i != -1 and j > i:
        obj = _try_json_loads(s[i : j + 1])
        if obj:
            return obj
    return None


def _parse_page_reply(raw: str) -> dict:
    """Extracts optional <part>, <done>, and clean markdown body from a page completion."""
    s = (raw or "").strip()
    part = 1
    done = False
    m_part = re.search(r"<part>\s*(\d+)\s*</part>", s, flags=re.I)
    if m_part:
        part = max(1, int(m_part.group(1)))
        s = re.sub(r"<part>\s*\d+\s*</part>", "", s, flags=re.I).strip()
    if re.search(r"<done\s*/?>", s, flags=re.I):
        done = True
        s = re.sub(r"<done\s*/?>", "", s, flags=re.I).strip()
    # Strip optional <tr...> / <fb...> wrappers if any
    s = re.sub(r"^\s*```(?:markdown|md)?\s*", "", s, flags=re.I)
    s = re.sub(r"\s*```\s*$", "", s)
    return {"md": s.strip(), "part": part, "done": done}


class JobManager:
    def __init__(
        self,
        jobs_dir: Path,
        lec_dir: Path,
        config_store: Any,
        isolated_cwd: Path,
    ):
        self.jobs_dir = jobs_dir
        self.lec_dir = lec_dir
        self.config_store = config_store
        self.isolated_cwd = isolated_cwd
        self.jobs_dir.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._procs: dict[str, subprocess.Popen] = {}
        self._cancelled: set[str] = set()

    def _job_path(self, jid: str) -> Path:
        return self.jobs_dir / f"{jid}.json"

    def _load_job(self, jid: str) -> dict | None:
        fp = self._job_path(jid)
        if not fp.is_file():
            return None
        try:
            return json.loads(fp.read_text(encoding="utf-8"))
        except Exception:
            return None

    def _save_job(self, job: dict) -> None:
        job["updatedAt"] = int(time.time() * 1000)
        _atomic_write_json(self._job_path(job["id"]), job)

    def _public_view(self, job: dict) -> dict:
        view = {
            "id": job["id"],
            "lectureId": job.get("lectureId"),
            "title": job.get("title") or job.get("topic") or "New Lecture",
            "status": job.get("status", "queued"),
            "stage": job.get("stage", "syllabus"),
            "stageLabel": job.get("stageLabel", ""),
            "model": job.get("mBuild") or "",
            "teachModel": job.get("mTeach") or "",
            "startedAt": job.get("startedAt", 0),
            "updatedAt": job.get("updatedAt", 0),
            "charsStreamed": job.get("charsStreamed", 0),
            "preview": job.get("preview", ""),
            "error": job.get("error", ""),
            "hasSyllabus": bool(job.get("hasSyllabus")),
            "pauseAfterSyllabus": bool(job.get("pauseAfterSyllabus", True)),
        }
        if view["status"] == "awaiting_approval" and view["lectureId"]:
            lec_fp = self.lec_dir / f"{view['lectureId']}.json"
            if lec_fp.is_file():
                try:
                    lec = json.loads(lec_fp.read_text(encoding="utf-8"))
                    view["syllabusPreview"] = {
                        "minutes": lec.get("minutes") or 0,
                        "runningExample": lec.get("runningExample") or "",
                        "narrativeArc": lec.get("narrativeArc") or "",
                        "parts": [
                            {
                                "group": p.get("group") or "",
                                "code": p.get("code") or "",
                                "title": p.get("title") or "",
                                "summary": p.get("summary") or "",
                            }
                            for p in ((lec.get("outline") or {}).get("parts") or [])
                        ],
                    }
                except Exception:
                    pass
        return view

    def list_jobs(self) -> list[dict]:
        out = []
        now = int(time.time() * 1000)
        for fp in sorted(self.jobs_dir.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True):
            try:
                job = json.loads(fp.read_text(encoding="utf-8"))
            except Exception:
                continue
            # Auto-prune very old completed/cancelled jobs (> 24h)
            if job.get("status") in ("done", "cancelled") and now - int(job.get("updatedAt", 0)) > 86400_000:
                fp.unlink(missing_ok=True)
                continue
            out.append(self._public_view(job))
        return out[:20]

    def get_job(self, jid: str) -> dict | None:
        j = self._load_job(jid)
        return self._public_view(j) if j else None

    def recover_interrupted(self, auto_resume: bool = True) -> int:
        """Marks any leftover `running` jobs from a previous crash as `interrupted` and optionally auto-resumes them."""
        recovered = 0
        for fp in self.jobs_dir.glob("*.json"):
            try:
                job = json.loads(fp.read_text(encoding="utf-8"))
            except Exception:
                continue
            if job.get("status") in ("running", "queued"):
                job["status"] = "interrupted"
                job["stageLabel"] = (
                    "Interrupted after syllabus saved — resuming Page 1…"
                    if job.get("hasSyllabus")
                    else "Interrupted during syllabus — resuming…"
                )
                self._save_job(job)
                recovered += 1
                if auto_resume:
                    self.resume_job(job["id"])
        return recovered

    def start_job(self, payload: dict) -> dict:
        jid = "job_" + uuid.uuid4().hex[:10]
        lid = payload.get("lectureId") or ("lec_" + uuid.uuid4().hex[:10])
        now = int(time.time() * 1000)

        # Persist any attached images to a job-local directory so crash recovery retains them
        shot_dir = self.jobs_dir / f"{jid}_shots"
        img_paths: list[str] = []
        raw_imgs = payload.get("images") or []
        if raw_imgs:
            shot_dir.mkdir(parents=True, exist_ok=True)
            for idx, item in enumerate(raw_imgs, 1):
                b64 = item.get("data") if isinstance(item, dict) else None
                mime = (item.get("mime") if isinstance(item, dict) else "image/jpeg") or "image/jpeg"
                if not b64:
                    continue
                ext = ".png" if "png" in mime else (".webp" if "webp" in mime else ".jpg")
                fp = shot_dir / f"image_{idx}{ext}"
                fp.write_bytes(base64.b64decode(b64))
                img_paths.append(str(fp))

        job = {
            "id": jid,
            "lectureId": lid,
            "status": "running",
            "stage": "syllabus",
            "stageLabel": "Stage 1/2 · Designing syllabus, Example Tournament & Rosetta Stone…",
            "startedAt": now,
            "updatedAt": now,
            "charsStreamed": 0,
            "preview": "",
            "error": "",
            "hasSyllabus": False,
            "pauseAfterSyllabus": bool(payload.get("pauseAfterSyllabus", True)),
            "syllabusApproved": False,
            "imgPaths": img_paths,
            # Full job specification saved for crash recovery:
            "title": payload.get("topic") or "New Lecture",
            "topic": payload.get("topic") or "",
            "bg": payload.get("bg") or "",
            "topics": payload.get("topics") or "",
            "lang": payload.get("lang") or "en",
            "minutes": int(payload.get("minutes") or 120),
            "autoDur": bool(payload.get("autoDur")),
            "usePedMem": bool(payload.get("usePedMem", True)),
            "researchMode": bool(payload.get("researchMode")),
            "roadmapNodeId": payload.get("roadmapNodeId") or "",
            "versionGroup": payload.get("versionGroup") or "",
            "versionNumber": int(payload.get("versionNumber") or 1),
            "versionNote": payload.get("versionNote") or "",
            "mBuild": payload.get("mBuild") or self.config_store.default_model_id(),
            "mTeach": payload.get("mTeach") or self.config_store.default_model_id(),
            "effort": payload.get("effort") or "",
            "refText": payload.get("refText") or "",
            "refNames": payload.get("refNames") or [],
            "provider": self.config_store.load_effective()["activeProvider"],
            "composePrompt": payload.get("composePrompt") or "",
            "page1PromptTemplate": payload.get("page1PromptTemplate") or "",
        }
        self._save_job(job)
        t = threading.Thread(target=self._run_worker, args=(jid,), daemon=True)
        t.start()
        return self._public_view(job)

    def resume_job(self, jid: str) -> dict | None:
        job = self._load_job(jid)
        if not job:
            return None
        with self._lock:
            if jid in self._procs:
                return self._public_view(job)
            self._cancelled.discard(jid)
        job["status"] = "running"
        job["error"] = ""
        if job.get("hasSyllabus"):
            job["syllabusApproved"] = True
            job["stage"] = "page1"
            job["stageLabel"] = "Stage 2/2 · Approved! Authoring Page 1…"
        else:
            job["stage"] = "syllabus"
            job["stageLabel"] = "Resuming Stage 1/2 · Designing syllabus & Rosetta Stone…"
        self._save_job(job)
        t = threading.Thread(target=self._run_worker, args=(jid,), daemon=True)
        t.start()
        return self._public_view(job)

    def cancel_job(self, jid: str) -> dict:
        with self._lock:
            self._cancelled.add(jid)
            proc = self._procs.get(jid)
        if proc and proc.poll() is None:
            try:
                proc.terminate()
            except Exception:
                pass
        job = self._load_job(jid)
        if job and job.get("status") not in ("done",):
            job["status"] = "cancelled"
            job["stageLabel"] = "Stopped by user"
            self._save_job(job)
        return {"ok": True}

    def dismiss_job(self, jid: str) -> dict:
        self.cancel_job(jid)
        self._job_path(jid).unlink(missing_ok=True)
        shutil.rmtree(self.jobs_dir / f"{jid}_shots", ignore_errors=True)
        return {"ok": True}

    def _run_completion(
        self,
        jid: str,
        prompt: str,
        model: str,
        effort: str,
        img_paths: list[str],
        on_chunk: Callable[[str], None],
        resume_id: str = "",
        keep_conv: bool = False,
    ) -> tuple[str, str]:
        cfg = self.config_store.load_effective()
        # A resumed job must not send saved student material to a different account provider.
        expected = (self._load_job(jid) or {}).get("provider")
        if expected and cfg["activeProvider"] != expected:
            raise RuntimeError(f"Select {expected} in Settings before resuming this lecture.")
        eff = effort if effort in ("low", "medium", "high") else ""
        mid = (model or "").strip()
        if mid not in {m[0] for m in self.config_store.models_for_provider(cfg)}:
            mid = self.config_store.default_model_id(cfg)

        def _is_cancelled() -> bool:
            with self._lock:
                return jid in self._cancelled

        def _reg_proc(proc: subprocess.Popen | None) -> None:
            with self._lock:
                if proc is None:
                    self._procs.pop(jid, None)
                else:
                    self._procs[jid] = proc

        def _on_text(txt: str) -> bool:
            on_chunk(txt)
            return not _is_cancelled()

        res = stream_completion(
            cfg=cfg,
            prompt=prompt,
            model=mid,
            effort=eff,
            want_json=False,
            image_paths=[Path(p) for p in img_paths if p],
            resume_id=resume_id,
            keep_conv=keep_conv,
            isolated_cwd=self.isolated_cwd,
            on_text=_on_text,
            cancel_check=_is_cancelled,
            register_proc=_reg_proc,
        )
        return res["text"], res.get("convId") or ""

    def _run_worker(self, jid: str) -> None:
        job = self._load_job(jid)
        if not job:
            return
        lid = job["lectureId"]
        lec_fp = self.lec_dir / f"{lid}.json"
        last_ckpt = 0.0

        def on_chunk(txt: str) -> None:
            nonlocal last_ckpt
            now = time.time()
            if now - last_ckpt >= 1.5:
                last_ckpt = now
                job["charsStreamed"] = len(txt)
                job["preview"] = txt[-180:].replace("\n", " ").strip()
                self._save_job(job)

        try:
            # ---------- STAGE 1: SYLLABUS, EXAMPLE TOURNAMENT & ROSETTA STONE ----------
            if not job.get("hasSyllabus") or not lec_fp.is_file():
                job["stage"] = "syllabus"
                job["stageLabel"] = "Stage 1/2 · Designing syllabus, Example Tournament & Rosetta Stone…"
                self._save_job(job)

                raw_syl, syl_conv_id = self._run_completion(
                    jid,
                    job["composePrompt"] + "\n\nFINAL FORMAT CHECK: Output ONLY a single valid raw JSON object (no markdown fences, no commentary).",
                    job["mBuild"],
                    job.get("effort") or "high",
                    job.get("imgPaths") or [],
                    on_chunk,
                    keep_conv=True,
                )
                o = _extract_json_obj(raw_syl)
                if not o or not isinstance(o.get("parts"), list) or not o["parts"]:
                    raise RuntimeError("Model returned invalid syllabus JSON. Click Resume to retry.")

                minutes = int(job.get("minutes") or 120)
                if job.get("autoDur"):
                    try:
                        em = int(round(float(o.get("estimatedMinutes", minutes))))
                        if 15 <= em <= 480:
                            minutes = em
                    except Exception:
                        pass

                rosetta = o.get("rosetta")
                if not (isinstance(rosetta, dict) and isinstance(rosetta.get("columns"), list) and isinstance(rosetta.get("rows"), list)):
                    rosetta = None

                parts = []
                for idx, x in enumerate(o["parts"][:28]):
                    if not isinstance(x, dict):
                        continue
                    parts.append({
                        "group": str(x.get("group") or "")[:120],
                        "code": str(x.get("code") or (idx + 1))[:12],
                        "title": str(x.get("title") or f"Section {idx + 1}")[:140],
                        "summary": str(x.get("summary") or "")[:450],
                    })

                lec = {
                    "id": lid,
                    "kind": "lec",
                    "topic": (job["topic"] or str(o.get("topic") or o.get("title") or ""))[:300],
                    "title": str(o.get("title") or job["topic"] or "Untitled Lecture")[:140],
                    "usePedMem": job["usePedMem"],
                    "researchMode": job["researchMode"],
                    "roadmapNodeId": job["roadmapNodeId"],
                    "versionGroup": job["versionGroup"] or job["roadmapNodeId"] or f"vg_{lid}",
                    "versionNumber": job["versionNumber"],
                    "versionNote": job["versionNote"] or (f"Version {job['versionNumber']}" if job["versionNumber"] > 1 else ""),
                    "conventions": str(o.get("conventions") or "")[:800],
                    "runningExample": str(o.get("runningExample") or "")[:800],
                    "narrativeArc": str(o.get("narrativeArc") or "")[:1400],
                    "authorConvId": syl_conv_id or "",
                    "rosetta": rosetta,
                    "refNotes": str(o.get("notes") or "")[:12000],
                    "refText": (job.get("refText") or "")[:60000],
                    "refNames": job.get("refNames") or [],
                    "bg": job["bg"],
                    "topics": job["topics"],
                    "minutes": minutes,
                    "pacingRationale": str(o.get("pacingRationale") or "")[:300],
                    "lang": job["lang"],
                    "mBuild": job["mBuild"],
                    "mTeach": job["mTeach"],
                    "effort": job["effort"],
                    "outline": {"parts": parts},
                    "pages": [],
                    "done": False,
                    "created": job["startedAt"],
                    "updated": int(time.time() * 1000),
                }
                _atomic_write_json(lec_fp, lec)
                job["title"] = lec["title"]
                job["hasSyllabus"] = True
                job["charsStreamed"] = 0
                job["preview"] = ""
                if job.get("pauseAfterSyllabus", True) and not job.get("syllabusApproved"):
                    job["status"] = "awaiting_approval"
                    job["stage"] = "review"
                    job["stageLabel"] = "Stage 1/2 complete · Review syllabus & approve to author Page 1"
                    self._save_job(job)
                    return
                job["stage"] = "page1"
                job["stageLabel"] = "Stage 2/2 · Syllabus saved! Authoring Page 1…"
                self._save_job(job)

            # ---------- STAGE 2: AUTHOR PAGE 1 ----------
            lec = json.loads(lec_fp.read_text(encoding="utf-8"))
            if not lec.get("pages"):
                lang_map = {
                    "he": "Hebrew (written right-to-left; keep math, code and standard symbols as they are)",
                    "ru": "Russian (keep standard LaTeX math, code, and notation as they are)",
                    "en": "English",
                }
                lang_desc = lang_map.get(lec.get("lang", "en"), "English")
                outline_lines = "\n".join(
                    f"{i+1}. {p.get('title','')} — {p.get('summary','')}"
                    for i, p in enumerate((lec.get("outline") or {}).get("parts") or [])
                )
                p1_prompt = (
                    f"You are writing Page 1 of the interactive monograph lecture \"{lec['title']}\".\n"
                    f"Language: {lang_desc}.\n"
                    f"Topic: {lec.get('topic','')}\n"
                    + (f"Locked Conventions: {lec['conventions']}\n" if lec.get("conventions") else "")
                    + (f"Running Example: {lec['runningExample']}\n" if lec.get("runningExample") else "")
                    + (f"Overarching Narrative Arc (keep this single story alive from Page 1 to the finale): {lec['narrativeArc']}\n" if lec.get("narrativeArc") else "")
                    + (f"Source Synthesis:\n{lec['refNotes']}\n" if lec.get("refNotes") else "")
                    + f"\nOutline:\n{outline_lines}\n\n"
                    + (job.get("page1PromptTemplate") or "")
                    + "\n\nSTRICT SINGLE-PAGE PACING & NARRATIVE FLOW RULES (CRITICAL — DO NOT VIOLATE):\n"
                    "- Target length: **200–300 words MAXIMUM** (fits cleanly on ONE physical A4 page, ~1 screen).\n"
                    "- **NEVER cover an entire section on Page 1!** Each section spans 2–4 pages. Page 1 should open the overarching story in a warm, direct lecturer voice—presenting the opening obstruction + 1 crisp concrete intuition/toy example (`:::zoo` or `:::ex`)—and end with either 1 short `:::check` OR a crisp 1-sentence forward narrative hook pulling directly into Page 2. Save formal definitions, theorems, and proofs for Page 2+.\n"
                    "- Use AT MOST **2–3 callout boxes** on this page (do NOT dump `:::cast`, `:::def`, `:::thm`, `:::proof`, `:::boundary` all onto one page!). When a commutative diagram clarifies structure, emit a `:::diagram Title` block containing real LaTeX `\\begin{tikzcd}[column sep=large, row sep=large] ... \\end{tikzcd}` (compiled locally by pdflatex+dvisvgm into crisp theme-matched vector SVG!), and optional `:::hint` inside `:::check`.\n"
                    "- Write clean Markdown with LaTeX math (`\\( ... \\)` inline, `\\[ ... \\]` display; never use `$` signs).\n"
                    "- Begin with `<part>1</part>` on the first line."
                )
                prev_conv = str(lec.get("authorConvId") or "").strip()
                if prev_conv and self.config_store.load_effective()["activeProvider"] == "agy":
                    p1_resume_prompt = (
                        f"Now author **Page 1** of the interactive monograph lecture \"{lec['title']}\" that you just designed above (in {lang_desc}).\n"
                        + "\nSTRICT SINGLE-PAGE PACING & NARRATIVE FLOW RULES (CRITICAL — DO NOT VIOLATE):\n"
                        "- Target length: **200–300 words MAXIMUM** (fits cleanly on ONE physical A4 page, ~1 screen).\n"
                        "- **NEVER cover an entire section on Page 1!** Each section spans 2–4 pages. Open the overarching narrative arc in a warm, direct lecturer voice—presenting the opening obstruction + 1 crisp concrete intuition/toy example (`:::zoo` or `:::ex`)—and end with either 1 short `:::check` OR a crisp 1-sentence forward narrative hook pulling directly into Page 2. Save formal definitions, theorems, and proofs for Page 2+.\n"
                        "- Use AT MOST **2–3 callout boxes** on this page. When a commutative diagram clarifies structure, emit a `:::diagram Title` block containing real LaTeX `\\begin{tikzcd}[column sep=large, row sep=large] ... \\end{tikzcd}`.\n"
                        "- Write clean Markdown with LaTeX math (`\\( ... \\)` inline, `\\[ ... \\]` display; never use `$` signs).\n"
                        "- Begin with `<part>1</part>` on the first line."
                    )
                    try:
                        raw_p1, p1_conv_id = self._run_completion(
                            jid,
                            p1_resume_prompt,
                            lec.get("mTeach") or job["mTeach"],
                            lec.get("effort") or "medium",
                            [],
                            on_chunk,
                            resume_id=prev_conv,
                            keep_conv=True,
                        )
                    except Exception:
                        raw_p1, p1_conv_id = self._run_completion(
                            jid,
                            p1_prompt,
                            lec.get("mTeach") or job["mTeach"],
                            lec.get("effort") or "medium",
                            [],
                            on_chunk,
                            keep_conv=True,
                        )
                else:
                    raw_p1, p1_conv_id = self._run_completion(
                        jid,
                        p1_prompt,
                        lec.get("mTeach") or job["mTeach"],
                        lec.get("effort") or "medium",
                        [],
                        on_chunk,
                        keep_conv=True,
                    )
                parsed = _parse_page_reply(raw_p1)
                if not parsed["md"]:
                    raise RuntimeError("Page 1 returned empty content. Click Resume to retry.")
                if p1_conv_id:
                    lec["authorConvId"] = p1_conv_id
                lec["pages"] = [{"md": parsed["md"], "fb": "", "rt": "", "part": parsed["part"]}]
                lec["updated"] = int(time.time() * 1000)
                _atomic_write_json(lec_fp, lec)

            job["status"] = "done"
            job["stage"] = "done"
            job["stageLabel"] = "Ready to open!"
            self._save_job(job)
            shutil.rmtree(self.jobs_dir / f"{jid}_shots", ignore_errors=True)
        except Exception as exc:
            with self._lock:
                is_cancel = jid in self._cancelled
            if is_cancel or str(exc) == "cancelled":
                job["status"] = "cancelled"
                job["stageLabel"] = "Stopped by user"
            else:
                job["status"] = "interrupted"
                job["error"] = str(exc)[:220]
                job["stageLabel"] = (
                    "Paused after syllabus saved — click Resume for Page 1"
                    if job.get("hasSyllabus")
                    else "Paused — click Resume to continue"
                )
            self._save_job(job)
