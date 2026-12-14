# 🎓 Lecture Pad

An interactive, local-first AI lecture & PDF study workbench for mathematics, computer science, physics, and technical self-study.

Compose unhurried monograph-style courses page by page with live handwriting/ink annotations, MathJax & TikZ commutative diagrams, multimodal Side Chat (snip any region or handwritten proof for AI feedback), PDF reader with split-view, and optional study roadmaps — all with **zero required external Python packages** (pure Python 3 stdlib).

---

## ✨ Features

- **Page-by-Page Interactive Lectures:** Generates structured syllabi, Rosetta Stones, and monograph-style chalkboard pages with zero skipped steps and lookahead prefetching.
- **Handwriting & Ink Canvas:** Pen, highlighter, eraser, text boxes, region snipping (`S`), undo history tree, and visual AI grading of your handwritten derivations.
- **MathJax + TikZ Diagrams:** Renders LaTeX math and `tikzcd` / TikZ commutative diagrams (with local `pdflatex` + `pdf2svg` if installed).
- **Multimodal Side Chat & Personas:** Ask questions about any lecture page or PDF region, switch between teaching personas (`Neutral`, `Socratic`, `Playful Co-Pilot`, `Mentor`, `Drill Coach`), and persist chat history on disk.
- **PDF Library & Split View:** Upload PDFs directly or optionally point Lecture Pad to a local documents folder. Annotate, chat, and open source PDFs side-by-side with lectures.
- **Pluggable AI Backends:** Works out of the box with:
  - **Google Gemini API** (API key)
  - **OpenAI / OpenAI-Compatible APIs** (OpenAI, OpenRouter, **Ollama**, **LM Studio**, Groq, etc.)
  - **Antigravity CLI (`agy`)** (auto-detected if installed, unlocking the optional Studio Operator drawer)
- **Customizable Student Profile:** Edit or import a Markdown background & pedagogical preferences sheet (`profile.example.md`) so every lecture matches your exact prerequisites and taste.
- **Night Terminal Themes & Dark Paper Mode:** 11 color schemes + Zathura-style dark PDF recoloring.

---

## 🚀 Quick Start

### 1. Clone & Run

```bash
git clone https://github.com/jjjon-the-great/lecture-pad.git
cd lecture-pad

# Optional: install pypdf for fast PDF page counting & roadmap PDF slicing
pip install -r requirements.txt

# Start the local server (Linux / macOS / Windows)
python3 server.py
```

Or on Linux/macOS, use the included launcher script (opens a standalone Chrome app window if available):

```bash
chmod +x ./lecture
./lecture
```

Then open **`http://127.0.0.1:8765`** in your browser.

### 2. Connect an AI Backend

Click **⚙️ Settings** in the top-right bar (or set environment variables before starting):

| Provider | In-UI Settings | Environment Variable(s) |
| :--- | :--- | :--- |
| **Google Gemini API** | Select `Google Gemini API` & paste key | `GEMINI_API_KEY=...` |
| **OpenAI / OpenRouter** | Select `OpenAI / Compatible` & paste key | `OPENAI_API_KEY=...` (optional `OPENAI_BASE_URL=...`) |
| **Ollama / LM Studio (Local)** | Click the `Ollama` or `LM Studio` preset & add your model name in Custom Models | `LECTURE_PROVIDER=openai OPENAI_BASE_URL=http://localhost:11434/v1` |
| **Antigravity CLI (`agy`)** | Auto-detected on `PATH` (or set binary path) | `AGY_BIN=/path/to/agy` |

Settings (including API keys) are stored locally in `data/config.json` (gitignored, `0600` permissions) and are never committed.

---

## ⚙️ Optional Integrations

All optional integrations can be configured in **⚙️ Settings** (or via `data/config.json` / env vars):

- **Student Profile:** Click **✏️ View / Edit** on the home screen to customize your background & preferences (starts from `profile.example.md`).
- **Local PDF Library:** Point `Local PDF Library Folder` (`LECTURE_DOCUMENTS_DIR`) to any folder of PDFs. Manually uploaded PDFs always work without this.
- **Study Roadmap:** Point `Study Roadmap Markdown File` (`LECTURE_ROADMAP_MD`) to a Markdown roadmap (see `roadmap.example.md` for the format).
- **TikZ Rendering:** Install `pdflatex` (TeX Live) and `pdf2svg` to render `tikzcd` / `tikzpicture` blocks to crisp SVGs locally.
- **Spotify Connect:** Optional mini-player in the bottom statusline — register a free Spotify Developer App with redirect URI `http://127.0.0.1:8765/api/spotify/callback` and paste its Client ID in Settings.
- **Weather Widget:** Optional Open-Meteo weather widget (no API key needed) — enable and set your city/coordinates in Settings.

---

## 🗂️ Project Structure

```text
lecture-pad/
├── server.py               # Local HTTP server & REST/NDJSON streaming API
├── config.py               # Unified config store (data/config.json + env vars)
├── llm_backend.py          # Pluggable streaming LLM + vision engine (agy / Gemini / OpenAI)
├── job_manager.py          # Crash-recoverable background lecture generation runner
├── documents_library.py    # Optional local PDF scanner + uploaded PDFs
├── roadmap_bridge.py       # Optional Markdown study roadmap parser & PDF slicer
├── studio_bridge.py        # Optional LaTeX lecture studio bridge
├── spotify_bridge.py       # Optional Spotify Connect OAuth PKCE bridge
├── index.html              # Single-page frontend shell
├── static/                 # Modular frontend JS/CSS + SVG favicon
├── lecture                 # Convenient Linux/macOS launcher script
├── profile.example.md      # Customizable student profile template
├── roadmap.example.md      # Optional study roadmap template
└── config.example.json     # Example configuration schema
```
