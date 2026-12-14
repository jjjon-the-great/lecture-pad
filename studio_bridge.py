#!/usr/bin/env python3
"""
studio_bridge.py
Read-only bridge that discovers composed LaTeX/Markdown Lecture Studios
from user-configured directories (`studioDirs` in config or `LECTURE_STUDIO_DIRS` env).
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
from pathlib import Path

try:
    from pypdf import PdfReader
except ImportError:
    PdfReader = None  # type: ignore[assignment]

DEFAULT_SEARCH_ROOTS: list[Path] = []


def get_search_roots(configured_dirs: list[str] | None = None) -> list[Path]:
    roots: list[Path] = list(DEFAULT_SEARCH_ROOTS)
    for p in configured_dirs or []:
        if str(p).strip():
            roots.append(Path(str(p).strip()).expanduser())
    extra = os.environ.get("LECTURE_STUDIO_DIRS", "").strip()
    if extra:
        for p in extra.split(os.pathsep):
            if p.strip():
                roots.append(Path(p.strip()).expanduser())
    seen: set[Path] = set()
    out: list[Path] = []
    for r in roots:
        if r.is_dir():
            rr = r.resolve()
            if rr not in seen:
                seen.add(rr)
                out.append(rr)
    return out


def slugify_studio(folder: Path) -> str:
    base = re.sub(r"[^A-Za-z0-9]+", "_", folder.name).strip("_").lower()
    short_hash = hashlib.sha1(str(folder.resolve()).encode("utf-8")).hexdigest()[:6]
    return f"st_{base[:36]}_{short_hash}"


def discover_studios(configured_dirs: list[str] | None = None) -> dict[str, Path]:
    studios: dict[str, Path] = {}
    for root in get_search_roots(configured_dirs):
        for child in sorted(root.iterdir()):
            if not child.is_dir() or child.name.startswith("."):
                continue
            if (child / "lecture_board.pdf").is_file() or (child / "lecture_plan.md").is_file():
                studios[slugify_studio(child)] = child
    return studios


def _parse_session_start(ss_text: str) -> dict:
    info: dict = {
        "title": "",
        "active_page": None,
        "total_pages": None,
        "completed": False,
        "conventions": "",
        "running_example": "",
    }
    if not ss_text:
        return info

    # Heading title: "# ... — Title"
    m_head = re.search(r"^#\s+.*?(?:—|--|-)\s*(.+)$", ss_text, re.MULTILINE)
    if m_head:
        info["title"] = m_head.group(1).strip()

    if re.search(r"COMPLETED|100%\s*Complete", ss_text, re.IGNORECASE):
        info["completed"] = True

    # Active Slide: Page `11 / 17` or Page 25 / 25
    m_pg = re.search(r"Active Slide[^\n]*?Page\s*`?(\d+)\s*/\s*(\d+)`?", ss_text, re.IGNORECASE)
    if m_pg:
        info["active_page"] = int(m_pg.group(1))
        info["total_pages"] = int(m_pg.group(2))

    # Extract Section 2 (Locked Conventions & Verified Literature)
    m_sec2 = re.search(
        r"^##\s*2\.\s*Locked Conventions.*?\n([\s\S]*?)(?=^##\s*3\.|\Z)",
        ss_text,
        re.MULTILINE,
    )
    if m_sec2:
        sec2 = m_sec2.group(1).strip()
        info["conventions"] = sec2[:1600]
        m_run = re.search(r"\*\*(?:Running [^*]+|Triple Running Thread)\*\*:\s*(.+)", ss_text)
        if m_run:
            info["running_example"] = m_run.group(1).strip()[:600]

    if not info["running_example"]:
        m_rt = re.search(r"\*\*(?:Triple Running Thread|Running Example[^*]*)\*\*:\s*(.+)", ss_text)
        if m_rt:
            info["running_example"] = m_rt.group(1).strip()[:600]

    return info


def _summarize_lesson_chunk(chunk: str, fallback: str) -> str:
    """Extracts a crisp, readable summary of key concepts/examples from a Lesson section."""
    highlights: list[str] = []
    skip_prefixes = ("ambient", "slide cue", "status", "pdf", "60-second", "readings", "warmup", "board cue")
    for ln in chunk.splitlines():
        s = ln.strip()
        if not s or s.startswith(("```", "|", "---", "<!--")):
            continue
        m_sub = re.match(r"^#{3,5}\s+(?:\d+\.\d+\.\d+\s+)?(.+)$", s)
        if m_sub:
            ht = m_sub.group(1).strip().rstrip(":")
            if not ht.lower().startswith(skip_prefixes):
                highlights.append(ht)
            continue
        m_bul = re.match(r"^[-*]\s+\*\*([^*]{3,70})\*\*[:\s—–\-]*(.*)$", s)
        if m_bul:
            k = m_bul.group(1).strip().rstrip(":")
            v = m_bul.group(2).strip().lstrip(":").strip()
            if not k.lower().startswith(skip_prefixes):
                item = f"{k}: {v[:95]}" if v else k
                highlights.append(item)
        if len(highlights) >= 3:
            break
    if highlights:
        return " · ".join(highlights)[:340]
    for ln in chunk.splitlines():
        s = ln.strip()
        if s and not s.startswith(("#", "|", "```", "---", ">")):
            return s[:260]
    return fallback[:240]


def _parse_parts_from_plan(plan_text: str, folder_name: str) -> tuple[str, list[dict]]:
    title = folder_name
    m_t = re.search(r"^#\s+(.+)$", plan_text, re.MULTILINE)
    if m_t:
        raw_t = re.sub(r"^[🎬🏗️🎓📘📐\s]+", "", m_t.group(1)).strip()
        if raw_t:
            title = raw_t

    parts: list[dict] = []
    # Match "# PART I: ...", "## Part 1 ...", "### PART I: ...", or "## Module 1: ..."
    part_matches = list(
        re.finditer(
            r"^#{1,3}\s+(?:[^\w#\n]*\s*)?((?:Part\s+[IVX\d]+|Module\s+\d+)[^\n]*)$",
            plan_text,
            re.MULTILINE | re.IGNORECASE,
        )
    )
    if part_matches:
        for idx, pm in enumerate(part_matches):
            p_title = pm.group(1).strip()
            start = pm.end()
            end = part_matches[idx + 1].start() if idx + 1 < len(part_matches) else len(plan_text)
            chunk = plan_text[start:end]

            # Look for granular Lesson X.Y headings inside this Part!
            lesson_matches = list(
                re.finditer(
                    r"^#{2,4}\s+(?:[^\w#\n]*\s*)?(?:Lesson\s+)?(\d+\.\d+)[:\s—–\-]+(.+)$",
                    chunk,
                    re.MULTILINE | re.IGNORECASE,
                )
            )
            if lesson_matches:
                for lidx, lm in enumerate(lesson_matches):
                    lcode = lm.group(1).strip()
                    ltitle = lm.group(2).strip()
                    lstart = lm.end()
                    lend = lesson_matches[lidx + 1].start() if lidx + 1 < len(lesson_matches) else len(chunk)
                    lchunk = chunk[lstart:lend]
                    lsum = _summarize_lesson_chunk(lchunk, ltitle)
                    parts.append(
                        {
                            "title": f"{lcode} — {ltitle}"[:140],
                            "summary": lsum,
                            "group": p_title[:120],
                            "code": lcode,
                        }
                    )
            else:
                # Fallback for Modules (like Kan Extensions) or Parts without Lesson subheadings
                lsum = _summarize_lesson_chunk(chunk, p_title)
                parts.append(
                    {
                        "title": p_title[:140],
                        "summary": lsum,
                        "group": "",
                        "code": str(idx + 1),
                    }
                )
    else:
        sec_matches = list(re.finditer(r"^##\s+(.+)$", plan_text, re.MULTILINE))
        for idx, sm in enumerate(sec_matches[:16], start=1):
            ht = sm.group(1).strip()
            if ht.lower().startswith(("0.", "conventions", "verified", "reference")):
                continue
            parts.append({"title": ht[:140], "summary": "", "group": "", "code": str(idx)})

    if not parts:
        parts = [{"title": "1.1 — Core Lecture", "summary": folder_name, "group": "Part I", "code": "1.1"}]
    return title, parts


def _split_tex_slides(tex_text: str, parts: list[dict]) -> list[dict]:
    if not tex_text or "\\begin{document}" not in tex_text:
        return []
    body = tex_text.split("\\begin{document}", 1)[1]
    body = body.split("\\end{document}", 1)[0]
    raw_slides = [chunk.strip() for chunk in re.split(r"\\newpage\b", body) if chunk.strip()]

    num_parts = max(1, len(parts))
    code_to_idx: dict[str, int] = {}
    group_first_idx: dict[int, int] = {}
    roman_map = {"I": 1, "II": 2, "III": 3, "IV": 4, "V": 5, "VI": 6}
    for i, p in enumerate(parts, start=1):
        c = str(p.get("code") or "").strip()
        if c:
            code_to_idx[c] = i
        g = str(p.get("group") or "")
        mg = re.search(r"Part\s+([IVX]+|\d+)", g, re.IGNORECASE)
        if mg:
            tok = mg.group(1).upper()
            pnum = roman_map.get(tok, int(tok) if tok.isdigit() else 0)
            if pnum and pnum not in group_first_idx:
                group_first_idx[pnum] = i

    slides: list[dict] = []
    current_idx = 1

    for idx, sl in enumerate(raw_slides, start=1):
        title = f"Slide {idx - 1}"
        header_probe = sl[:500]
        m_dual = re.search(
            r"\\slideheaderdual(?:\[[^\]]*\])?\{[^}]*\}\{([^}]*)\}\{([^}]*)\}\{([^}]*)\}",
            sl,
        )
        if m_dual:
            part_str, t_str, badge_str = m_dual.group(1), m_dual.group(2), m_dual.group(3)
            title = f"{t_str.strip()} ({badge_str.strip()})" if badge_str.strip() else t_str.strip()
            header_probe = f"{t_str} {badge_str} {part_str} {sl[:350]}"
        else:
            m_sh = re.search(r"\\slideheader(?:\[[^\]]*\])?\{([^}]*)\}\{([^}]*)\}", sl)
            if m_sh:
                t_str, badge_str = m_sh.group(1), m_sh.group(2)
                title = f"{t_str.strip()} ({badge_str.strip()})" if badge_str.strip() else t_str.strip()
                header_probe = f"{t_str} {badge_str} {sl[:350]}"

        # Prefer exact Lesson X.Y match (e.g. 1.3, 2.1, 3.2), then fallback to Part Roman/number
        m_code = re.search(r"\b(\d+\.\d+)\b", header_probe)
        if m_code and m_code.group(1) in code_to_idx:
            current_idx = code_to_idx[m_code.group(1)]
        else:
            m_p = re.search(r"Part\s+([IVX]+|\d+)", header_probe, re.IGNORECASE)
            if m_p:
                tok = m_p.group(1).upper()
                pnum = roman_map.get(tok, int(tok) if tok.isdigit() else 0)
                if pnum in group_first_idx and current_idx < group_first_idx[pnum]:
                    current_idx = group_first_idx[pnum]

        clean_title = re.sub(r"\\[A-Za-z]+\{([^}]*)\}", r"\1", title).replace("\\&", "&").replace("$", "")
        part_clamped = max(1, min(num_parts, current_idx))
        is_sideboard = bool(re.search(r"Side-Board", sl, re.IGNORECASE))
        md_for_ai = (
            f"## {clean_title.strip()}\n\n"
            f"*(Pre-built LaTeX slide {idx} from `lecture_board.pdf`; student sees the exact compiled typeset slide & diagrams)*\n\n"
            f"```latex\n{sl[:5500]}\n```"
        )
        slides.append(
            {
                "page_num": idx,
                "title": clean_title.strip(),
                "part": part_clamped,
                "kind": "clarify" if is_sideboard else "page",
                "md": md_for_ai,
            }
        )
    return slides


def build_imported_lecture_record(slug: str, folder: Path) -> dict:
    ss_path = folder / "SESSION_START.md"
    plan_path = folder / "lecture_plan.md"
    tex_path = folder / "lecture_board.tex"
    pdf_path = folder / "lecture_board.pdf"
    ros_pdf = folder / "rosetta_stone.pdf"

    ss_text = ss_path.read_text(encoding="utf-8", errors="replace") if ss_path.is_file() else ""
    plan_text = plan_path.read_text(encoding="utf-8", errors="replace") if plan_path.is_file() else ""
    tex_text = tex_path.read_text(encoding="utf-8", errors="replace") if tex_path.is_file() else ""

    ss_info = _parse_session_start(ss_text)
    plan_title, parts = _parse_parts_from_plan(plan_text, folder.name)
    title = ss_info["title"] or plan_title or folder.name

    pdf_pages = 0
    if pdf_path.is_file() and PdfReader is not None:
        try:
            pdf_pages = len(PdfReader(str(pdf_path)).pages)
        except Exception:
            pdf_pages = 0

    tex_slides = _split_tex_slides(tex_text, parts)
    total_slides = pdf_pages or len(tex_slides)

    all_slide_objs: list[dict] = []
    for pno in range(1, total_slides + 1):
        ts = tex_slides[pno - 1] if pno - 1 < len(tex_slides) else None
        all_slide_objs.append(
            {
                "md": ts["md"] if ts else f"## Slide {pno}\n\n*(Pre-built slide {pno} of `{folder.name}`)*",
                "fb": "",
                "rt": "",
                "part": ts["part"] if ts else 1,
                "kind": ts["kind"] if ts else "page",
                "slideImg": f"/api/studios/{slug}/slide/{pno}.png" if pdf_pages else "",
                "studioPage": pno,
            }
        )

    # Determine how many pre-built slides are initially visible vs queued in prebuiltQueue
    active_pg = ss_info["active_page"]
    if ss_info["completed"] or not active_pg or active_pg >= total_slides:
        shown = all_slide_objs
        queued = []
    else:
        shown = all_slide_objs[:active_pg]
        queued = all_slide_objs[active_pg:]

    if not shown and all_slide_objs:
        shown = [all_slide_objs[0]]
        queued = all_slide_objs[1:]

    mtime_ms = int(
        max(
            (p.stat().st_mtime for p in (ss_path, plan_path, pdf_path) if p.is_file()),
            default=0,
        )
        * 1000
    )

    ref_notes = ""
    if ss_text:
        ref_notes = f"=== SESSION_START.md ===\n{ss_text[:10000]}"

    title = re.sub(r"^Lecture\s+Plan\s*:\s*", "", title, flags=re.I).strip() or folder.name
    num_groups = len({p.get("group") for p in parts if p.get("group")})
    est_minutes = max(60, min(480, (num_groups if num_groups else max(1, len(parts) // 3)) * 90))

    return {
        "id": slug,
        "kind": "lec",
        "studioSlug": slug,
        "studioDir": str(folder),
        "hasRosettaPdf": ros_pdf.is_file(),
        "rosettaImgUrl": f"/api/studios/{slug}/rosetta.png" if ros_pdf.is_file() else "",
        "rosettaPdfUrl": f"/api/studios/{slug}/pdf/rosetta_stone.pdf" if ros_pdf.is_file() else "",
        "topic": title,
        "title": title[:140],
        "usePedMem": True,
        "conventions": ss_info["conventions"],
        "runningExample": ss_info["running_example"],
        "rosetta": None,
        "refNotes": ref_notes,
        "refText": plan_text[:120000],
        "refNames": [p.name for p in (ss_path, plan_path, tex_path) if p.is_file()],
        "bg": "",
        "topics": "",
        "minutes": est_minutes,
        "lang": "en",
        "mBuild": "gemini-4-carbon-high",
        "mTeach": "gemini-4-carbon-medium",
        "effort": "medium",
        "outline": {"parts": parts},
        "pages": shown,
        "prebuiltQueue": queued,
        "prebuiltTotal": total_slides,
        "done": bool(ss_info["completed"]),
        "created": mtime_ms,
        "updated": mtime_ms,
    }


def list_studio_pdf_books(studios: dict[str, Path], existing_books_dir: Path) -> list[dict]:
    """Discovers compiled PDF decks inside studio folders so they appear in 'הספרייה שלי'."""
    out: list[dict] = []
    pdf_candidates = [
        ("board", "lecture_board.pdf", "שקפי ההרצאה"),
        ("rosetta", "rosetta_stone.pdf", "אבן רוזטה"),
        ("workbook", "worked_solutions_workbook.pdf", "חוברת פתרונות מלאים"),
        ("playbook", "playbook.pdf", "Playbook"),
    ]
    for slug, folder in studios.items():
        ss_path = folder / "SESSION_START.md"
        plan_path = folder / "lecture_plan.md"
        ss_text = ss_path.read_text(encoding="utf-8", errors="replace") if ss_path.is_file() else ""
        plan_text = plan_path.read_text(encoding="utf-8", errors="replace") if plan_path.is_file() else ""
        ss_info = _parse_session_start(ss_text)

        for tag, fname, heb_tag in pdf_candidates:
            fp = folder / fname
            if not fp.is_file():
                continue
            bid = f"b_{slug}_{tag}"
            saved_meta_path = existing_books_dir / f"{bid}.json"
            if saved_meta_path.is_file():
                try:
                    saved = json.loads(saved_meta_path.read_text(encoding="utf-8"))
                    # Keep page count fresh if deck grew!
                    n_pages = len(PdfReader(str(fp)).pages) if PdfReader is not None else saved.get("n", 1)
                    saved["n"] = n_pages
                    saved["size"] = fp.stat().st_size
                    saved["studioPdfUrl"] = f"/api/studios/{slug}/pdf/{fname}"
                    saved["studioRefText"] = (ss_text + "\n\n" + plan_text)[:80000]
                    out.append(saved)
                    continue
                except Exception:
                    pass

            try:
                n_pages = len(PdfReader(str(fp)).pages) if PdfReader is not None else 1
            except Exception:
                continue

            init_last = 0
            if tag == "board" and ss_info["active_page"]:
                init_last = max(0, min(n_pages - 1, ss_info["active_page"] - 1))

            mtime_ms = int(fp.stat().st_mtime * 1000)
            out.append(
                {
                    "id": bid,
                    "kind": "book",
                    "studioBook": True,
                    "studioSlug": slug,
                    "studioFile": fname,
                    "studioPdfUrl": f"/api/studios/{slug}/pdf/{fname}",
                    "studioRefText": (ss_text + "\n\n" + plan_text)[:80000],
                    "title": f"{folder.name} — {heb_tag}",
                    "name": fname,
                    "n": n_pages,
                    "size": fp.stat().st_size,
                    "lastPage": init_last,
                    "annotated": [],
                    "chat": [],
                    "created": mtime_ms,
                    "updated": mtime_ms,
                    "lang": "en",
                }
            )
    return out


def render_pdf_page_png(pdf_path: Path, page_1idx: int, cache_dir: Path, dpi: int = 360) -> Path:
    cache_dir.mkdir(parents=True, exist_ok=True)
    mtime_ns = pdf_path.stat().st_mtime_ns
    key = hashlib.sha1(f"{pdf_path}:{mtime_ns}:p{page_1idx}:r{dpi}".encode("utf-8")).hexdigest()[:16]
    out_png = cache_dir / f"slide_{key}.png"
    if out_png.is_file():
        return out_png

    prefix = cache_dir / f".tmp_{key}"
    subprocess.run(
        [
            "pdftoppm",
            "-png",
            "-r",
            str(dpi),
            "-f",
            str(page_1idx),
            "-l",
            str(page_1idx),
            "-singlefile",
            str(pdf_path),
            str(prefix),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    tmp_png = Path(f"{prefix}.png")
    os.replace(tmp_png, out_png)
    return out_png
