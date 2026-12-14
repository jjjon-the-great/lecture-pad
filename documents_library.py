#!/usr/bin/env python3
"""
documents_library.py
Read-only hierarchical scanner & Smart-Shelf classifier for an optional local PDF library
plus manually uploaded PDFs in `data/books/`.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
from pathlib import Path

try:
    from pypdf import PdfReader
except ImportError:
    PdfReader = None  # type: ignore[assignment]

SKIP_DIR_NAMES = {
    "node_modules",
    "venv",
    ".venv",
    "__pycache__",
    ".git",
    ".idea",
    ".vscode",
    "student_work",
}

SMART_SHELVES = [
    ("lecture_studios", "🎓 Lecture Studios & Slide Decks", 1),
    ("recent_drops", "📥 Uploaded & Root PDFs", 2),
    ("library_docs", "📚 Local Library Documents", 3),
]
SHELF_META = {sid: (label, rank) for sid, label, rank in SMART_SHELVES}


def get_documents_root(configured_dir: str = "") -> Path | None:
    raw = (configured_dir or "").strip() or os.environ.get("LECTURE_DOCUMENTS_DIR", "").strip()
    if not raw:
        return None
    p = Path(raw).expanduser().resolve()
    return p if p.is_dir() else None


def doc_id_for_path(rel_posix: str) -> str:
    h = hashlib.sha1(rel_posix.encode("utf-8")).hexdigest()[:14]
    return f"doc_{h}"


def classify_shelf(rel_posix: str, is_studio: bool) -> tuple[str, str, int]:
    if is_studio:
        sid = "lecture_studios"
    elif "/" not in rel_posix:
        sid = "recent_drops"
    else:
        sid = "library_docs"
    label, rank = SHELF_META[sid]
    return sid, label, rank


def _load_page_cache(cache_file: Path) -> dict[str, list[int]]:
    if not cache_file.is_file():
        return {}
    try:
        return json.loads(cache_file.read_text(encoding="utf-8")) or {}
    except Exception:
        return {}


def _save_page_cache(cache_file: Path, data: dict[str, list[int]]) -> None:
    try:
        cache_file.parent.mkdir(parents=True, exist_ok=True)
        tmp = cache_file.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, cache_file)
    except Exception:
        pass


def _fast_pdf_pages(fp: Path, st: os.stat_result, cache: dict[str, list[int]]) -> tuple[int, bool]:
    key = str(fp)
    prev = cache.get(key)
    if isinstance(prev, list) and len(prev) == 3 and prev[0] == st.st_size and prev[1] == st.st_mtime_ns:
        return prev[2], False

    pages = 0
    if PdfReader is not None:
        try:
            pages = len(PdfReader(str(fp), strict=False).pages)
        except Exception:
            pages = 0
    if pages <= 0:
        # Lightweight regex fallback if pypdf is missing or PDF trailer has quirks
        try:
            raw = fp.read_bytes()
            counts = [int(m) for m in re.findall(rb"/Count\s+(\d+)", raw)]
            pages = max(counts) if counts else 1
        except Exception:
            pages = 1
    cache[key] = [st.st_size, st.st_mtime_ns, pages]
    return pages, True


def _parse_active_page(ss_text: str) -> int | None:
    m = re.search(r"Active Slide[^\n]*?Page\s*`?(\d+)\s*/\s*\d+`?", ss_text, re.IGNORECASE)
    return int(m.group(1)) if m else None


def scan_documents_library(
    data_dir: Path,
    books_dir: Path,
    hidden_ids: set[str],
    configured_docs_dir: str = "",
) -> tuple[list[dict], dict[str, Path]]:
    """
    Returns:
      - list of book metadata dicts (for `/api/store/books`)
      - mapping `book_id -> resolved Path` (for serving `/api/docs-pdf/<book_id>` safely)
    """
    docs_root = get_documents_root(configured_docs_dir)
    pad_data_resolved = data_dir.resolve()
    cache_file = data_dir / "pdf_pages_cache.json"
    page_cache = _load_page_cache(cache_file)
    cache_dirty = False

    # Load any saved user annotations / reading progress on documents
    saved_meta: dict[str, dict] = {}
    if books_dir.is_dir():
        for mp in books_dir.glob("*.json"):
            try:
                obj = json.loads(mp.read_text(encoding="utf-8"))
                if obj.get("id"):
                    saved_meta[obj["id"]] = obj
            except Exception:
                pass

    # Memoize studio context per folder so multiple PDFs in one studio share a single read
    studio_ctx_cache: dict[Path, tuple[bool, str, int | None]] = {}

    def get_folder_studio_ctx(folder: Path) -> tuple[bool, str, int | None]:
        if folder in studio_ctx_cache:
            return studio_ctx_cache[folder]
        ss_fp = folder / "SESSION_START.md"
        pl_fp = folder / "lecture_plan.md"
        is_st = (folder / "lecture_board.pdf").is_file() and (ss_fp.is_file() or pl_fp.is_file())
        if not is_st:
            studio_ctx_cache[folder] = (False, "", None)
            return (False, "", None)
        ss_txt = ss_fp.read_text(encoding="utf-8", errors="replace") if ss_fp.is_file() else ""
        pl_txt = pl_fp.read_text(encoding="utf-8", errors="replace") if pl_fp.is_file() else ""
        act_pg = _parse_active_page(ss_txt)
        ctx = (ss_txt + "\n\n" + pl_txt)[:80000]
        studio_ctx_cache[folder] = (True, ctx, act_pg)
        return (True, ctx, act_pg)

    items: list[dict] = []
    id_to_path: dict[str, Path] = {}

    if docs_root and docs_root.is_dir():
        for dirpath, dirnames, filenames in os.walk(docs_root, topdown=True):
            cur_dir = Path(dirpath)
            # Prune hidden, cache, venv, and data directories
            kept_dirs = []
            for d in sorted(dirnames):
                if d.startswith(".") or d in SKIP_DIR_NAMES:
                    continue
                cand = (cur_dir / d).resolve()
                if cand == pad_data_resolved:
                    continue
                kept_dirs.append(d)
            dirnames[:] = kept_dirs

            has_lecture_board = "lecture_board.pdf" in filenames
            for fn in sorted(filenames):
                if fn.startswith(".") or not fn.lower().endswith(".pdf"):
                    continue
                if fn == "current_slide.pdf" and has_lecture_board:
                    continue
                if fn.endswith("_tmp.pdf"):
                    continue

                fp = cur_dir / fn
                try:
                    st = fp.stat()
                except OSError:
                    continue
                if st.st_size < 100:
                    continue

                rel_posix = fp.relative_to(docs_root).as_posix()
                folder_rel = cur_dir.relative_to(docs_root).as_posix()
                if folder_rel == ".":
                    folder_rel = ""

                bid = doc_id_for_path(rel_posix)
                id_to_path[bid] = fp.resolve()
                if bid in hidden_ids:
                    continue

                n_pages, changed = _fast_pdf_pages(fp, st, page_cache)
                if changed:
                    cache_dirty = True
                if n_pages <= 0:
                    continue

                is_studio, st_ctx, act_pg = get_folder_studio_ctx(cur_dir)
                shelf_id, shelf_label, shelf_rank = classify_shelf(rel_posix, is_studio)

                pretty_stem = fn[:-4].replace("_", " ").strip()
                if is_studio:
                    studio_label_map = {
                        "lecture_board.pdf": "Slide Deck",
                        "rosetta_stone.pdf": "Rosetta Stone",
                        "worked_solutions_workbook.pdf": "Worked Solutions Workbook",
                    }
                    suffix = studio_label_map.get(fn, pretty_stem)
                    display_title = f"{cur_dir.name} — {suffix}"
                else:
                    display_title = pretty_stem

                mtime_ms = int(st.st_mtime * 1000)
                init_last = 0
                if is_studio and fn == "lecture_board.pdf" and act_pg:
                    init_last = max(0, min(n_pages - 1, act_pg - 1))

                prev_meta = saved_meta.get(bid)
                last_page = prev_meta.get("lastPage", init_last) if prev_meta else init_last
                annotated = prev_meta.get("annotated", []) if prev_meta else []
                chat_hist = prev_meta.get("chat", []) if prev_meta else []
                updated_ms = max(mtime_ms, int(prev_meta.get("updated") or 0)) if prev_meta else mtime_ms
                user_touched = bool(
                    annotated
                    or chat_hist
                    or (prev_meta and prev_meta.get("lastPage", 0) != init_last)
                )

                rec = {
                    "id": bid,
                    "kind": "book",
                    "docBook": True,
                    "studioBook": is_studio,
                    "studioPdfUrl": f"/api/docs-pdf/{bid}",
                    "studioRefText": st_ctx if is_studio else "",
                    "relPath": rel_posix,
                    "folderPath": folder_rel,
                    "shelfId": shelf_id,
                    "shelfLabel": shelf_label,
                    "shelfRank": shelf_rank,
                    "userTouched": user_touched,
                    "title": display_title[:160],
                    "name": fn,
                    "n": n_pages,
                    "size": st.st_size,
                    "lastPage": max(0, min(n_pages - 1, int(last_page or 0))),
                    "annotated": annotated,
                    "chat": chat_hist,
                    "created": mtime_ms,
                    "updated": updated_ms,
                    "lang": "en",
                }
                items.append(rec)

    if cache_dirty:
        _save_page_cache(cache_file, page_cache)

    # Also include any manually uploaded PDFs stored directly in `lecture_pad/data/books/`
    for bid, obj in saved_meta.items():
        if bid in hidden_ids or bid in id_to_path or bid.startswith("b_st_"):
            continue
        if (books_dir / f"{bid}.pdf").is_file() or obj.get("local") or obj.get("asset"):
            obj.setdefault("folderPath", "Uploaded PDFs")
            obj.setdefault("relPath", f"uploaded/{obj.get('name') or obj.get('title') or bid}")
            obj.setdefault("shelfId", "recent_drops")
            obj.setdefault("shelfLabel", SHELF_META["recent_drops"][0])
            obj.setdefault("shelfRank", SHELF_META["recent_drops"][1])
            obj["userTouched"] = True
            items.append(obj)

    items.sort(key=lambda x: (x.get("shelfRank", 99), -(x.get("updated") or 0), x.get("title", "")))
    return items, id_to_path
