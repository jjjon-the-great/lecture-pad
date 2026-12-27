# Lecturepad

A local-first app for studying lectures, reading PDFs and annotating pages by hand.

## Install

**Windows and macOS** · [Download the latest installers](https://github.com/jjjon-the-great/lecture-pad/releases/latest). On Windows x64, run the setup EXE. On macOS 14 or newer, open the DMG for Apple Silicon (`arm64`) or Intel (`x86_64`) and drag Lecturepad to Applications. Both include Python and the desktop runtime. Windows builds are unsigned and Mac builds are ad-hoc signed without notarization, so the OS may show a publisher warning.

**Fedora** · Add the signed repository once, then install or update through DNF.

```sh
curl -fsSL https://raw.githubusercontent.com/jjjon-the-great/lecture-pad/main/packaging/linux/lecturepad.repo | sudo tee /etc/yum.repos.d/lecturepad.repo >/dev/null
sudo dnf install lecturepad
```

**Debian 13 and newer** · The APT package requires PySide6 WebEngine from the distribution. These commands also work on Ubuntu releases that provide those dependencies.

```sh
sudo install -d -m 0755 /etc/apt/keyrings
base=https://raw.githubusercontent.com/jjjon-the-great/lecture-pad/main/packaging/linux
sudo curl -fsSL "$base/lecturepad.asc" -o /etc/apt/keyrings/lecturepad.asc
sudo curl -fsSL "$base/lecturepad.sources" -o /etc/apt/sources.list.d/lecturepad.sources
sudo apt update
sudo apt install lecturepad
```

The Linux signing key fingerprint is `9B9B 7855 D291 2A96 A2FB 398B 799A 735E 87B3 5790`. Individual [RPM](https://github.com/jjjon-the-great/lecture-pad/releases/latest/download/lecturepad.noarch.rpm) and [DEB](https://github.com/jjjon-the-great/lecture-pad/releases/latest/download/lecturepad_all.deb) files are also available.

Open **Lecturepad** from the application menu. The desktop app starts its own loopback server. No Chrome installation is needed. Sign in separately to any AI provider you plan to use.

### Where your work lives

Installed apps store the library in the user account, so an upgrade can replace the application without replacing your files.

| Platform | Library directory |
|---|---|
| Linux | `~/.local/share/Lecturepad/data` (or under `$XDG_DATA_HOME`) |
| Windows | `%LOCALAPPDATA%\Lecturepad\data` |
| macOS | `~/Library/Application Support/Lecturepad/data` |
| Source launcher | `data/` in the checkout |

To reuse an existing checkout's library in the installed app, stop its server, back up `data/` and copy its contents into the empty library directory. Alternatively, set `LECTUREPAD_DATA_DIR` to that directory before starting the app. Run a single server per library. Browser preferences such as the theme are stored separately from your files.

[Build and release instructions](packaging/README.md)

## ✨ Features

- **Page-by-Page Interactive Lectures:** Generates structured syllabi, Rosetta Stones, and monograph-style chalkboard pages with zero skipped steps and lookahead prefetching.
- **Handwriting & Ink Canvas:** Pen, highlighter, eraser, text boxes, region snipping (`S`), undo history tree, and visual AI grading of your handwritten derivations.
- **MathJax + TikZ Diagrams:** Renders LaTeX math and `tikzcd` / TikZ commutative diagrams (with local `pdflatex` + `pdf2svg` if installed).
- **Multimodal Side Chat & Personas:** Ask questions about any lecture page or PDF region, switch between teaching personas (`Neutral`, `Socratic`, `Playful Co-Pilot`, `Mentor`, `Drill Coach`), and persist chat history on disk.
- **PDF Library & Split View:** Upload PDFs directly or optionally point Lecture Pad to a local documents folder. Annotate, chat, and open source PDFs side-by-side with lectures.
- **Pluggable AI Backends:** Works out of the box with:
  - **Codex, Grok Build, Claude Code and Hermes Agent** via the installed CLI
  - **Antigravity CLI (`agy`)** (auto-detected if installed, unlocking the optional Studio Operator drawer)
- **Customizable Student Profile:** Edit or import a Markdown background & pedagogical preferences sheet (`profile.example.md`) so every lecture matches your exact prerequisites and taste.
- **Appearance** has four dark themes (Erez, Alon, Oren and Brosh) and four light themes (Zayit, Shaked, Tamar and Shita). Erez is the default. Brosh and Shita are grayscale. The palette icon at the foot of the sidebar opens the gallery. The reader menu also offers ivory paper and PDF recoloring.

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

For a desktop window on Linux or macOS, install PySide6 and use the source launcher. It starts the background server and shares the checkout’s library.

```bash
python3 -m pip install PySide6
./lecture
```

For browser mode, open **`http://127.0.0.1:8765`** after running the server or use `./lecture --browser`. Linux developers can register their checkout in the app menu with `python3 packaging/linux/install-user.py`.

### 2. Explore the study desk

Choose **New lecture** to start from a topic or source files. Choose **Start blank** in the composer for a page of notes and chat. **Import PDF** opens a document in the reader. Press **Ctrl+K** (or **Cmd+K**) on the study desk to search lectures and PDFs.

The three sample lectures work without an AI account. Opening one adds a local copy to Lectures so you can keep your annotations. Generating new pages and using chat require an agent.

**Lectures** remembers your gallery or list preference in this browser. Lecture Pad draws covers locally from the topic or PDF title. The gallery includes 504 designs across the sciences, humanities, arts, trades and other fields. When a topic has no clear match, Lecture Pad chooses from 24 general designs. Changing themes recolors the artwork.

Repeating a topic keeps the same design across versions and devices. Numbered lessons cycle through the matching designs. Untitled notes use their record ID. Existing records get covers without rewriting your files. Run `node --test test_covers.cjs` to check the gallery after adding designs.

To read a reference next to a lecture, open the reader’s three-dot menu and choose **Open PDF alongside**. Search by title or folder, then select a PDF. This option appears when the library contains a PDF available through the local server.

### 3. Connect an agent

Open **Settings → AI provider**. Choose an agent and sign in with its official command-line application on the machine running the server. Each agent is optional. Lecture Pad starts the installed CLI for study requests and leaves authentication to that CLI. It does not need a copy of your subscription token.

| Choice | Command to run in a terminal | Account and attachments |
|---|---|---|
| [Codex](https://developers.openai.com/codex/cli/) | `codex login` | Choose ChatGPT. Supports images with a vision model. |
| [Grok Build](https://x.ai/cli) | `grok login` | Cursor / Grok account. Text only in this integration. |
| [Antigravity](https://antigravity.google/docs/cli/headless/) | `agy login` | Google account. Supports images and conversation resume. |
| [Claude Code](https://code.claude.com/docs/en/quickstart) | `claude auth login` | Choose your Claude account. Text only in this integration. |
| [Hermes Agent](https://hermes-agent.nousresearch.com/) | `hermes model` | Uses the configured Hermes provider and its billing. Up to one image. |

Use recent CLI versions on the server's PATH. You can also set `AGY_BIN` for Antigravity. **Not found** means the server could not find the executable. **Check account** runs status or model commands without submitting a study prompt. **Check CLI** for Hermes checks the command only. Verify your model and billing in Hermes before use. Plan limits, model availability and any metered charges depend on each account. **Test AI Connection** sends a small prompt and may consume usage.

Choose **Save settings** to apply your selection. Codex, Grok Build and Antigravity can add discovered IDs to the model menus after an account check. Leave the default model blank to use the provider default, or enter a model ID. Each provider keeps separate preferences. The four new agents return completed answers, and Lecture Pad sends the relevant history with each request. The Studio Operator drawer still runs Antigravity separately.

**Server default** follows `LECTURE_PROVIDER` (`codex`, `grok`, `claude`, `hermes` or `agy`). When it is unset, Lecture Pad uses Antigravity if available. Choosing an agent directly overrides the server default.

If your previous provider is unavailable, choose an agent before generating new content. Saving settings drops obsolete API credentials from the local, gitignored `data/config.json` file.

---

## ⚙️ Optional Integrations

All optional integrations can be configured in **Settings** (or via `data/config.json` / env vars):

- **Student Profile:** Open **Learning profile** in the sidebar to customize your background & preferences (starts from `profile.example.md`).
- **Local PDF Library:** Point `Local PDF Library Folder` (`LECTURE_DOCUMENTS_DIR`) to any folder of PDFs. Manually uploaded PDFs always work without this.
- **Study Roadmap:** Point `Study Roadmap Markdown File` (`LECTURE_ROADMAP_MD`) to a Markdown roadmap (see `roadmap.example.md` for the format).
- **TikZ Rendering:** Install `pdflatex` (TeX Live) and `pdf2svg` to render `tikzcd` / `tikzpicture` blocks to crisp SVGs locally.
- **Spotify Connect:** Optional mini-player in the sidebar — register a free Spotify Developer App with redirect URI `http://127.0.0.1:8765/api/spotify/callback` and paste its Client ID in Settings.
- **Weather Widget:** Optional Open-Meteo weather widget (no API key needed) — enable and set your city/coordinates in Settings.

---

## 🗂️ Project Structure

```text
lecture-pad/
├── desktop.py              # Native Lecturepad window
├── packaging/              # Desktop launchers, icons and installers
├── server.py               # Local HTTP server & REST/NDJSON streaming API
├── config.py               # Unified config store (data/config.json + env vars)
├── agent_cli.py           # Local agent commands and account checks
├── llm_backend.py          # Agent routing and image handling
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
