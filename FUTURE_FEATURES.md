# Lecture Pad — Future Features & Architecture Backlog

*Last updated: 2026-12-03*

---

## 1. De-Monolithing `lecture_pad/index.html`
* **Goal:** Split the ~4,500-line single-file `index.html` into clean, zero-build-step static modules served by `server.py`:
  * `static/theme.css` — Night Terminal palettes, Dark Slate-Paper monograph styles, custom scrollbars, responsive rules.
  * `static/core.js` — Persistence store, PDF.js reader, ink canvas, undo tree, zoom/layout.
  * `static/lecture.js` — Composer, multi-version branching, Blank Lecture mode, on-the-spot `<slide>` insertion, Rosetta Stone & debrief modals.
  * `static/lecture.js` — Prompts, Side Chat, personas (`Neutral`/`Socratic`/`Co-Pilot`/`Mentor`/`Drill Coach`), Hybrid Slide Beat Cache + lookahead prefetch.
  * `static/roadmap.js` — Roadmap Hyperlecture tab, PDF page-slicing, Source Literature sidebar shortcuts, active-frontier centering.
  * `static/widgets.js` — Living ASCII Cedar canvas, Multi-Mode Hero Widget (`LECTUREFETCH` / Daily Commutative Diagram / Schedule / Weather), top-left Schedule pill.
  * `static/spotify.js` — Spotify Connect statusline mini-player, popover, queue viewer/editor, device transfer.
* **Payoff:** Faster targeted edits, zero Temporal Dead Zone (TDZ) ordering bugs, cleaner diffs, easier sharing/maintenance.

---

## 2. SSE / Push Updates for Spotify & Background Jobs
* **Goal:** Replace periodic client polling (`setInterval`) with Server-Sent Events (`GET /api/events`) from `server.py`.
* **Scope:**
  * Push Spotify playback state, track/album-art transitions, and queue updates cleanly on change (eliminates repetitive `GET /api/spotify/state` log spam).
  * Push live generation job stage transitions (`syllabus` → `page1` → `done`) and streaming char counts in real time.

---

## 3. ✅ Vector Commutative & String Diagram Support in Web Slides *(Implemented 2026-12-03)*
* **Goal:** Enable crisp, publication-grade mathematical diagrams directly inside Dark Slate-Paper web monograph slides (instead of ASCII/array approximations).
* **Approach:**
  * Add a `:::diagram` callout block in the markdown renderer supporting clean declarative inline SVG commutative diagrams (objects, labeled 1-arrows, curved 2-cell double arrows `\Rightarrow`, pullback corners, and 2D/3D TQFT string/cobordism diagrams) — or optional `TikZJax` / `quiver`-style grid rendering.
  * Theme-aware stroke/text colors (`var(--ink)`, `var(--gold)`, `var(--accT)`) so diagrams look crisp on both Dark Slate-Paper and Ivory Paper.

---

## 4. Dynamic Chat-Aware Background Part Batching
* **Goal:** Pre-generate upcoming pages in the background (e.g., 2–4 pages ahead in a Part) so flipping pages feels instant — **while staying dynamically adaptive to live Side Chat responses and ink feedback**.
* **Mechanism:**
  * Background worker in `job_manager.py` pre-generates upcoming pages `k+1, k+2, ...` into a **staged buffer** tagged with a `contextHash` (hash of recent chat Q&A + pinned notes + handwriting feedback + current `conventions`).
  * If you read straight ahead with no major detours, `k+1` opens in **0 ms** from the staged buffer.
  * If you ask a probing question in Side Chat, insert an on-the-spot `<slide>`, or express confusion on a drill, `contextHash` invalidates any stale staged pages (or runs a fast lightweight **patch/re-alignment pass** on staged `k+1` to weave in your new insight/example) before showing it!

---

## 5. Pluggable AI Backend Layer
* **Status:** Core pluggable backend (`agy` CLI + Gemini API + OpenAI-compatible/Ollama) is implemented in `llm_backend.py` & `config.py`. Future: direct Anthropic Messages API & per-persona custom prompts.
* **Providers:**
  * `agy` (default local Antigravity CLI)
  * Direct HTTP providers (pure stdlib `urllib.request`, zero pip dependencies): `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, and local `OLLAMA_HOST`.
  * Configurable via environment variables or a clean Settings modal.

---

## 6. ✅ Visual & Reading Ergonomics Upgrades *(Implemented 2026-12-03)*
* **Collapsible `:::proof` & `:::check` Hints on Web Monograph Pages:** Fold long proofs and drill hints behind `▸ Show Proof` / `▸ Hint` so pages stay scannable and drills aren't spoiled before you try them in ink.
* **Side-by-Side Split View (`Lecture | Source PDF`):** Open cited literature right beside the active lecture at the exact page offset without leaving the lecture or juggling browser tabs.
* **Color-Coded Page Type Pips in Left Outline (`#parts`):** Subtle visual markers distinguishing Core Monograph pages (olive), On-the-Spot Chat Slides / Side-Boards (gold), and Mastered sections (dimmed check).

---

## 7. ✅ AI Token Efficiency Optimizations *(Implemented 2026-12-03)*
* **Compact `pedMemBlock` for Side Chat & Beat Prefetch:** Keep full profile + pedagogical memory for Syllabus & Page Authoring, but inject a concise ~300-token digest (instead of ~3,500–4,000 tokens) into routine Side Chat & Beat Prefetch calls.
* **Skip Redundant PDF Page Images When Extracted Text Is Clean:** Avoid attaching 6 preview images to Stage 1 syllabus calls when `pdf.js` already extracted clean text—eliminates the extra `read_file` multi-turn round-trip that doubles Stage 1 input tokens and latency.
* **Session-Scoped `agy` Conversation Reuse (`--resume`):** Reuse one `agy` conversation per lecture for Side Chat turns (taking advantage of prompt caching) instead of spawning a fresh stateless `agy --print` call every turn.
* **Smarter `⚡ Auto` Beat Prefetch Trigger:** Only begin lookahead prefetching (`+1` slide) after you actually click `Deliver Slide` in the current session, so casual slide-skimming never burns background tokens.

---

## 8. ✅ Theme-Matched PDF & Monograph Paper Recoloring (True Zathura `recolor`) *(Implemented 2026-12-03)*
* **Goal:** Make PDF pages, synced LaTeX slides (`🌑 Zathura All`), and web monograph sheets (`.sheet.web-gen`) adopt the active color scheme's exact dark paper (`var(--bar)`) and ink (`var(--ink)`) instead of uniform dark gray (`invert(0.9)`).
* **Approach:**
  * Replace the generic `filter: invert(.90) hue-rotate(180deg)` with a dynamic inline SVG `<feColorMatrix>` filter (or `invert(1)` + `mix-blend-mode` composited over `var(--bar)`) that maps white PDF paper → `var(--bar)` and black PDF text → `var(--ink)`.
  * Swap `.sheet.web-gen`'s hardcoded `#131812` surface to `var(--bar)` so web monograph pages shift seamlessly across Green, Kanagawa, Rosé Pine, Tokyo Night, Phosphor CRT, etc.


