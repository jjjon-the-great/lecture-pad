#!/usr/bin/env python3
"""
roadmap_bridge.py
Optional parser for a user-configured Markdown study/research roadmap (`roadmap.md`).
Supports structured nodes (`#### Item P1.1:`, `#### Goal G1.1:`), PDF page-slicing,
compact spine digests, and non-destructive local checkbox state.
"""

from __future__ import annotations

import hashlib
import io
import json
import os
import re
import shutil
from pathlib import Path
from urllib.parse import unquote, urlparse

try:
    from pypdf import PdfReader, PdfWriter
except ImportError:
    PdfReader = None  # type: ignore[assignment]
    PdfWriter = None  # type: ignore[assignment]


def get_roadmap_path(configured_path: str = "") -> Path | None:
    raw = (configured_path or "").strip() or os.environ.get("LECTURE_ROADMAP_MD", "").strip()
    if not raw:
        return None
    p = Path(raw).expanduser()
    return p if p.is_file() else None


# Optional book-to-PDF page offsets (also parsed dynamically from `PDF = book + N` in roadmap.md)
KNOWN_PDF_OFFSETS: dict[str, int] = {}
KNOWN_CHAPTER_BOOK_RANGES: dict[tuple[str, str], list[tuple[int, int]]] = {}


def _load_local_checks(state_file: Path) -> dict[str, bool]:
    if not state_file.is_file():
        return {}
    try:
        return json.loads(state_file.read_text(encoding="utf-8")) or {}
    except Exception:
        return {}


def save_local_check(state_file: Path, check_key: str, checked: bool) -> dict[str, bool]:
    cur = _load_local_checks(state_file)
    cur[check_key] = bool(checked)
    state_file.parent.mkdir(parents=True, exist_ok=True)
    tmp = state_file.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(cur, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, state_file)
    return cur


def sync_checks_to_roadmap_file(roadmap_path: Path, backup_dir: Path, state_file: Path) -> dict:
    """Applies local checkbox overrides in `state_file` cleanly to `roadmap_path` with a `.bak` backup."""
    overrides = _load_local_checks(state_file)
    if not roadmap_path.is_file():
        raise FileNotFoundError(f"roadmap.md not found at {roadmap_path}")
    if not overrides:
        return {"updatedLines": 0, "backupPath": ""}

    # Resolve symlink target so we backup & atomically write the real file without breaking symlinks!
    real_target = roadmap_path.resolve()
    raw = real_target.read_text(encoding="utf-8")
    backup_dir.mkdir(parents=True, exist_ok=True)
    bak_path = backup_dir / "roadmap.md.bak"
    shutil.copy2(real_target, bak_path)

    lines = raw.splitlines(keepends=True)
    updated_count = 0
    for idx, line in enumerate(lines):
        m = re.match(r"^(\s*-\s*\[)([ xX])(\]\s+)(.+)$", line.rstrip("\r\n"))
        if not m:
            continue
        body_clean = m.group(4).strip()
        key = hashlib.sha1(body_clean.encode("utf-8")).hexdigest()[:12]
        if key in overrides:
            want_char = "x" if overrides[key] else " "
            if m.group(2).lower() != want_char.strip() and (m.group(2) != " " or want_char != " "):
                if (m.group(2) in ("x", "X")) != overrides[key]:
                    eol = "\r\n" if line.endswith("\r\n") else ("\n" if line.endswith("\n") else "")
                    lines[idx] = f"{m.group(1)}{want_char}{m.group(3)}{m.group(4)}{eol}"
                    updated_count += 1

    if updated_count > 0:
        tmp = real_target.with_name(f".{real_target.name}.tmp")
        tmp.write_text("".join(lines), encoding="utf-8")
        os.replace(tmp, real_target)

    return {"updatedLines": updated_count, "backupPath": str(bak_path)}


STUDIO_PDF_NAMES = {"lecture_board.pdf", "rosetta_stone.pdf", "worked_solutions_workbook.pdf", "current_slide.pdf"}


def _extract_file_links(block: str) -> list[dict]:
    refs: list[dict] = []
    seen: set[str] = set()
    for m in re.finditer(r"\[`?([^`\]]+)`?\]\((file:///[^)]+\.pdf)\)", block, re.IGNORECASE):
        label, uri = m.group(1).strip(), m.group(2).strip()
        parsed = urlparse(uri)
        fpath = Path(unquote(parsed.path))
        if fpath.name.lower() in STUDIO_PDF_NAMES:
            continue
        key = str(fpath)
        if key in seen:
            continue
        seen.add(key)
        # Capture surrounding context lines mentioning chapters/pages
        pos = m.start()
        ctx_window = block[max(0, pos - 60) : min(len(block), pos + 520)]
        # Parse explicit `(pp. A–B)` or `PDF pp. A–B` ranges in ctx_window
        book_ranges: list[tuple[int, int]] = []
        pdf_ranges: list[tuple[int, int]] = []
        for pm in re.finditer(r"(PDF\s+)?pp?\.\s*(\d+)\s*[–\-—]+\s*(\d+)", ctx_window, re.IGNORECASE):
            a, b = int(pm.group(2)), int(pm.group(3))
            if b >= a:
                if pm.group(1):
                    pdf_ranges.append((a, b))
                else:
                    book_ranges.append((a, b))

        offset = KNOWN_PDF_OFFSETS.get(fpath.name.lower(), 0)
        m_off = re.search(r"PDF(?:\s*page)?\s*=\s*(?:book|thesis)(?:\s*page)?\s*\+\s*(\d+)", ctx_window, re.IGNORECASE)
        if m_off:
            offset = int(m_off.group(1))

        refs.append(
            {
                "label": label,
                "name": fpath.name,
                "path": str(fpath),
                "exists": fpath.is_file(),
                "offset": offset,
                "bookRanges": book_ranges,
                "pdfRanges": pdf_ranges,
            }
        )
    return refs


def _match_studio_for_node(node_id: str, studios_by_slug: dict[str, Path]) -> str | None:
    patterns = {
        "P1.1": ["1_cat_calculations"],
        "P1.2": ["kan_extensions"],
        "P1.3": ["bicategories"],
        "P1.4": ["enriched_day_convolution", "enriched"],
    }
    pats = patterns.get(node_id, [])
    for slug in studios_by_slug:
        if any(p in slug for p in pats):
            return slug
    return None


def _collect_linked_web_lectures(lec_dir: Path | None) -> dict[str, list[dict]]:
    by_node: dict[str, list[dict]] = {}
    if not lec_dir or not lec_dir.is_dir():
        return by_node
    for fp in sorted(lec_dir.glob("*.json")):
        try:
            obj = json.loads(fp.read_text(encoding="utf-8"))
            nid = str(obj.get("roadmapNodeId") or "").strip().upper()
            lid = str(obj.get("id") or "").strip()
            if nid and lid and not obj.get("studioSlug"):
                by_node.setdefault(nid, []).append(
                    {
                        "id": lid,
                        "title": str(obj.get("title") or lid)[:100],
                        "pages": len(obj.get("pages") or []),
                        "researchMode": bool(obj.get("researchMode")),
                        "versionNumber": int(obj.get("versionNumber") or 1),
                        "versionNote": str(obj.get("versionNote") or "")[:40],
                    }
                )
        except Exception:
            pass
    return by_node


def parse_roadmap(
    roadmap_path: Path | None,
    state_file: Path,
    studios_by_slug: dict[str, Path],
    lec_dir: Path | None = None,
) -> dict:
    if not roadmap_path or not roadmap_path.is_file():
        return {"ok": False, "nodes": [], "paradigms": [], "frontier": {}}

    text = roadmap_path.read_text(encoding="utf-8", errors="replace")
    overrides = _load_local_checks(state_file)
    web_lecs_by_node = _collect_linked_web_lectures(lec_dir)

    # 1. Parse Active Strategic Frontier
    active_proj = ""
    active_item = ""
    m_ap = re.search(r"\*\*Active Project:\*\*\s*\*(.+?)\*|\*\*Active Project:\*\*\s*(.+)", text)
    if m_ap:
        active_proj = (m_ap.group(1) or m_ap.group(2) or "").strip("* ")
    m_ai = re.search(r"\*\*Active Working Item:\*\*\s*(.+)", text)
    if m_ai:
        active_item = m_ai.group(1).strip("* ")

    # 2. Parse Phase A (`#### Item P1.x: ...`) and Phase B (`#### Goal G1.x: ...`)
    node_headers = list(
        re.finditer(
            r"^####\s+(?:Item|Goal)\s+([PG]\d+\.\d+)\s*:\s*(.+)$",
            text,
            re.MULTILINE,
        )
    )
    # Stop before "## 🏛️ Foundational Paradigm Frameworks"
    paradigm_sec = re.search(r"^##\s+.*Foundational Paradigm Frameworks.*$", text, re.MULTILINE)
    end_of_nodes = paradigm_sec.start() if paradigm_sec else len(text)

    nodes: list[dict] = []
    for idx, nh in enumerate(node_headers):
        nid = nh.group(1).strip()
        ntitle = nh.group(2).strip()
        start = nh.end()
        end = node_headers[idx + 1].start() if idx + 1 < len(node_headers) else end_of_nodes
        block = text[start:end].strip()

        phase = "A" if nid.startswith("P") else "B"
        m_st = re.search(r"\*\*Status:\*\*\s*`?([^`\n]+)`?", block)
        raw_status = m_st.group(1).strip() if m_st else ("Queued" if phase == "A" else "Backlog")

        status_kind = "queued"
        if "Completed" in raw_status or "Mastered" in raw_status or "🟢" in raw_status:
            status_kind = "done"
        elif "In-Progress" in raw_status or "Active" in raw_status or "🟡" in raw_status:
            status_kind = "active"
        elif phase == "B":
            status_kind = "research"

        m_est = re.search(r"\*\*Estimated Time:\*\*\s*([^\n]+)", block)
        est_str = m_est.group(1).strip() if m_est else ("4–6 hrs" if phase == "B" else "")
        est_minutes = 120
        m_hrs = re.search(r"(\d+)\s*[–\-—]\s*(\d+)\s*hours?|(\d+)\s*hr", est_str, re.IGNORECASE)
        if m_hrs:
            h_val = int(m_hrs.group(1) or m_hrs.group(3))
            est_minutes = min(360, max(60, h_val * 60))
        elif status_kind == "research":
            est_minutes = 90

        # Skip-for-now guardrails
        skips = [s.strip() for s in re.findall(r"\*Skip for now[^:]*:\*\s*([^\n]+)", block, re.IGNORECASE)]
        if not skips:
            skips = [s.strip() for s in re.findall(r"treat the remaining ([^.\n]+as unnecessary[^\n.]*)", block, re.IGNORECASE)]

        # Parse checklist items (`- [x] **[Lv 1]** ...` or `- [ ] ...`)
        checks: list[dict] = []
        for cm in re.finditer(r"^\s*-\s*\[([ xX])\]\s*(.+)$", block, re.MULTILINE):
            raw_done = cm.group(1).lower() == "x"
            c_body = cm.group(2).strip()
            ckey = hashlib.sha1(c_body.encode("utf-8")).hexdigest()[:12]
            is_done = overrides.get(ckey, raw_done)
            lvl_m = re.match(r"^\*\*\[(Lv\s*\d+)\]\*\*\s*(.+)$", c_body)
            level = lvl_m.group(1) if lvl_m else ("Goal" if phase == "B" else "")
            label_txt = lvl_m.group(2).strip() if lvl_m else c_body
            checks.append(
                {
                    "key": ckey,
                    "level": level,
                    "text": label_txt,
                    "rawText": c_body,
                    "done": is_done,
                }
            )

        # If all checks are ticked locally, reflect mastery visually!
        if checks and all(c["done"] for c in checks) and status_kind in ("queued", "active"):
            status_kind = "done"

        refs = _extract_file_links(block)
        for r in refs:
            fb_ranges = KNOWN_CHAPTER_BOOK_RANGES.get((nid, r["name"].lower()))
            if fb_ranges and not r["bookRanges"] and not r["pdfRanges"]:
                r["bookRanges"] = fb_ranges

        linked_studio = _match_studio_for_node(nid, studios_by_slug)
        studio_folder = studios_by_slug.get(linked_studio) if linked_studio else None
        studio_links = {}
        if linked_studio and studio_folder:
            if (studio_folder / "lecture_board.pdf").is_file():
                studio_links["boardPdfUrl"] = f"/api/studios/{linked_studio}/pdf/lecture_board.pdf"
            if (studio_folder / "rosetta_stone.pdf").is_file():
                studio_links["rosettaPdfUrl"] = f"/api/studios/{linked_studio}/pdf/rosetta_stone.pdf"
        linked_web_lecs = web_lecs_by_node.get(nid.upper(), [])

        # Extract concise literature markdown bullets for UI display
        lit_lines = []
        for ln in block.splitlines():
            s_ln = ln.strip()
            if s_ln.startswith(("* **Core Reading", "* **Supplemental", "* *Selective", "* *Skip", "* **Equivalence", "* Generalize", "* Cross-reference", "* [`")):
                clean_ln = re.sub(r"\[`?([^`\]]+)`?\]\(file:///[^)]+\)", r"`\1`", s_ln)
                lit_lines.append(clean_ln)

        nodes.append(
            {
                "id": nid,
                "phase": phase,
                "title": ntitle,
                "statusRaw": raw_status,
                "status": status_kind,
                "estimatedText": est_str,
                "estimatedMinutes": est_minutes,
                "checks": checks,
                "refs": refs,
                "skips": skips,
                "literatureNotes": "\n".join(lit_lines),
                "rawBlock": re.sub(r"\(file:///[^)]+\)", "", block),
                "linkedStudioSlug": linked_studio,
                "studioLinks": studio_links,
                "linkedLectures": linked_web_lecs,
            }
        )

    # 3. Parse Paradigms (Option A..D)
    paradigms: list[dict] = []
    if paradigm_sec:
        p_text = text[paradigm_sec.end() :]
        for pm in re.finditer(r"^\*\s+\*\*(Option\s+[A-D]:[^*]+)\*\*([\s\S]*?)(?=^\*\s+\*\*Option\s+[A-D]:|\Z)", p_text, re.MULTILINE):
            ptitle = pm.group(1).strip()
            pbody = re.sub(r"\[`?([^`\]]+)`?\]\(file:///[^)]+\)", r"`\1`", pm.group(2).strip())
            paradigms.append({"title": ptitle, "body": pbody})

    return {
        "ok": True,
        "sourcePath": str(roadmap_path),
        "hasPendingSync": bool(overrides),
        "frontier": {
            "activeProject": active_proj,
            "activeItem": active_item,
        },
        "nodes": nodes,
        "paradigms": paradigms,
    }


def build_roadmap_spine_digest(roadmap_data: dict) -> str:
    """Compact ~1.2 KB Prerequisite & Horizon Spine injected into lectures and chats."""
    if not roadmap_data.get("ok"):
        return ""
    if PdfReader is None or PdfWriter is None:
        raise RuntimeError("PDF slicing requires `pypdf` (`pip install pypdf`).")
    nodes = roadmap_data.get("nodes") or []
    mastered = [f"{n['id']} ({n['title']})" for n in nodes if n["status"] == "done"]
    active = [f"{n['id']} ({n['title']})" for n in nodes if n["status"] == "active"]
    upcoming = [f"{n['id']} ({n['title']})" for n in nodes if n["phase"] == "A" and n["status"] == "queued"]
    goals = [f"{n['id']} ({n['title']})" for n in nodes if n["phase"] == "B"]

    lines = [
        "=== STUDY & RESEARCH ROADMAP SPINE ===",
        f"Overarching Goal: {roadmap_data.get('frontier', {}).get('activeProject') or 'Active Research & Study Roadmap'}",
    ]
    if mastered:
        lines.append("Already Mastered [x] (Use freely as sharp callbacks; do NOT waste space re-teaching from scratch): " + "; ".join(mastered))
    if active:
        lines.append("Currently Active Node: " + "; ".join(active))
    if upcoming:
        lines.append("Immediate Downstream Preliminaries: " + " -> ".join(upcoming))
    if goals:
        lines.append("Phase B Open Thesis Horizons (target `[NEXT-LEVEL PREVIEW]` hooks toward these): " + "; ".join(goals[:6]))
    return "\n".join(lines)


def build_pdf_scope_index(roadmap_data: dict) -> dict[str, str]:
    """Maps lowercase PDF filename -> Roadmap scope & 'Skip for now' guidance for the PDF Book Reader."""
    idx: dict[str, list[str]] = {}
    for n in roadmap_data.get("nodes") or []:
        for r in n.get("refs") or []:
            fn = r["name"].lower()
            ranges_desc = []
            for a, b in r.get("bookRanges") or []:
                off = r.get("offset") or 0
                ranges_desc.append(f"book pp. {a}–{b}" + (f" (PDF pp. {a+off}–{b+off}, offset +{off})" if off else ""))
            for a, b in r.get("pdfRanges") or []:
                ranges_desc.append(f"PDF pp. {a}–{b}")
            entry = f"- [{n['id']}: {n['title']}]" + (f" -> Focus: {', '.join(ranges_desc)}" if ranges_desc else "")
            if n.get("skips"):
                entry += f" | SKIP FOR NOW: {'; '.join(n['skips'])}"
            idx.setdefault(fn, []).append(entry)
    return {fn: "\n".join(lines) for fn, lines in idx.items()}


def slice_node_pdfs(roadmap_data: dict, node_id: str) -> dict:
    """
    Extracts ONLY the exact focused page ranges cited by `node_id` in `roadmap.md`
    (applying `PDF = book + offset`!), returning extracted text + sliced PDF metadata
    so 1-Click 'Compose Lecture' never dumps an entire 300-page book into context!
    """
    if PdfReader is None or PdfWriter is None:
        raise RuntimeError("PDF slicing requires `pypdf` (`pip install pypdf`).")
    nodes = roadmap_data.get("nodes") or []
    node = next((n for n in nodes if n["id"].upper() == node_id.upper()), None)
    if not node:
        raise ValueError(f"Roadmap node {node_id!r} not found")

    attachments: list[dict] = []
    for r in node.get("refs") or []:
        fp = Path(r["path"])
        if not fp.is_file():
            continue
        reader = PdfReader(str(fp), strict=False)
        total = len(reader.pages)
        off = r.get("offset") or 0

        target_pdf_pages: list[int] = []  # 1-indexed
        for a, b in r.get("pdfRanges") or []:
            target_pdf_pages.extend(range(max(1, a), min(total, b) + 1))
        for a, b in r.get("bookRanges") or []:
            target_pdf_pages.extend(range(max(1, a + off), min(total, b + off) + 1))

        # Deduplicate preserving order; cap at 45 pages max per reference so extraction stays fast & laser-focused
        seen_p: set[int] = set()
        ordered_pages = []
        for pno in target_pdf_pages:
            if 1 <= pno <= total and pno not in seen_p:
                seen_p.add(pno)
                ordered_pages.append(pno)

        if not ordered_pages:
            # If no explicit page numbers were parsed (e.g. a short paper), take first 25 pages
            ordered_pages = list(range(1, min(total, 25) + 1))
        else:
            ordered_pages = ordered_pages[:50]

        text_chunks: list[str] = []
        writer = PdfWriter()
        for pno in ordered_pages:
            pg = reader.pages[pno - 1]
            writer.add_page(pg)
            try:
                txt = (pg.extract_text() or "").strip()
            except Exception:
                txt = ""
            book_p_note = f" (book p. {pno - off})" if off and pno > off else ""
            text_chunks.append(f"[PDF p. {pno}{book_p_note}]\n{txt}")

        pdf_buf = io.BytesIO()
        writer.write(pdf_buf)
        range_tag = f"pp_{ordered_pages[0]}-{ordered_pages[-1]}" if ordered_pages else "excerpt"
        stem = fp.stem.replace(" ", "_")[:36]
        attachments.append(
            {
                "name": f"{node['id']}_{stem}_{range_tag}.pdf",
                "sourceName": fp.name,
                "pagesExtracted": len(ordered_pages),
                "pdfPageList": [ordered_pages[0], ordered_pages[-1]] if ordered_pages else [],
                "offset": off,
                "text": "\n\n".join(text_chunks)[:60000],
                "pdfBytesB64": __import__("base64").b64encode(pdf_buf.getvalue()).decode("ascii"),
            }
        )

    return {
        "ok": True,
        "node": node,
        "attachments": attachments,
    }
