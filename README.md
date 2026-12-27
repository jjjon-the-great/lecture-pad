# Lecturepad

Read a PDF next to your lecture, write in the margins, or clip a diagram and ask about it in chat. Lecturepad saves your lectures, PDFs and notes on your computer.

## Install

The Windows and Mac installers include Python. On Linux, the package manager installs it for you.

### Windows

Download the [Windows x64 installer](https://github.com/jjjon-the-great/lecture-pad/releases/latest) and run the `.exe`. It installs for your account. Open **Lecturepad** from the Start menu. Windows may show an unknown publisher warning because the installer is unsigned.

### macOS

On macOS 14 or later, open **About This Mac** to check your processor. Download the [disk image](https://github.com/jjjon-the-great/lecture-pad/releases/latest) ending in `arm64.dmg` for Apple Silicon or `x86_64.dmg` for Intel. Open it and drag Lecturepad into Applications. The app is ad hoc signed. Apple hasn’t notarized it, so macOS may warn you when you open it.

### Fedora

Run these commands once to get updates through DNF.

```sh
base=https://raw.githubusercontent.com/jjjon-the-great/lecture-pad/main/packaging/linux
sudo curl -fsSL "$base/lecturepad.repo" -o /etc/yum.repos.d/lecturepad.repo
sudo dnf install lecturepad
```

### Debian 13 and later

These commands also work on Ubuntu releases that include PySide6 WebEngine.

```sh
sudo install -d -m 0755 /etc/apt/keyrings
base=https://raw.githubusercontent.com/jjjon-the-great/lecture-pad/main/packaging/linux
sudo curl -fsSL "$base/lecturepad.asc" -o /etc/apt/keyrings/lecturepad.asc
sudo curl -fsSL "$base/lecturepad.sources" -o /etc/apt/sources.list.d/lecturepad.sources
sudo apt update
sudo apt install lecturepad
```

If you added the Linux repository before the move to GitHub Releases, run the commands for your distribution again. They replace the old repository address and leave your library alone.

You can also download the [RPM](https://github.com/jjjon-the-great/lecture-pad/releases/latest/download/lecturepad.noarch.rpm) or [DEB](https://github.com/jjjon-the-great/lecture-pad/releases/latest/download/lecturepad_all.deb) directly. [SHA256SUMS](https://github.com/jjjon-the-great/lecture-pad/releases/latest/download/SHA256SUMS) lists checksums for all five installers. The Linux signing key fingerprint is `9B9B 7855 D291 2A96 A2FB 398B 799A 735E 87B3 5790`.

## Your first lecture

Try one of the three samples on the study desk. Opening a sample saves a copy in **Lectures** so you can write on it. You can also **Import PDF** or choose **New lecture** and then **Start blank**. You can do all of this without an AI account.

To read a source alongside your notes, open the lecture’s three-dot menu, choose **Open PDF alongside**, then search for a title or folder. Press `S` to clip part of a page. On the study desk, `Ctrl+K` (`Cmd+K` on Mac) searches lectures and PDFs.

**Lectures** remembers whether you prefer a list or a gallery. Lecturepad picks a cover locally from the topic or PDF title. Repeating a topic gives you the same cover. Numbered lessons cycle through related designs. The artwork follows your theme.

The palette icon in the sidebar opens **Appearance**. There are four light themes and four dark ones. Brosh and Shita are grayscale. The reader has separate controls for paper color and PDF recoloring.

## Generating lectures and using chat

Install one of the command-line tools below and sign in on the computer running Lecturepad. Under **Settings > AI provider**, pick that tool and click **Save settings**. Lecturepad uses the account you signed in with. Your provider’s usage limits and charges apply.

| Provider | Terminal command | Attachments |
|---|---|---|
| [Codex](https://developers.openai.com/codex/cli/) | `codex login` | Images with a vision model |
| [Grok Build](https://x.ai/cli) | `grok login` | Text only |
| [Antigravity](https://antigravity.google/docs/cli/headless/) | `agy login` | Images |
| [Claude Code](https://code.claude.com/docs/en/quickstart) | `claude auth login` | Text only |
| [Hermes Agent](https://hermes-agent.nousresearch.com/) | `hermes model` | One image |

**Check account** checks the tool without sending a prompt. For Hermes, **Check CLI** only checks that the command is installed. **Test AI connection** sends a short prompt and can count toward your usage.

If the tool shows up as **Not found**, check that it’s on the app’s `PATH`. You can also set `AGY_BIN` to the Antigravity executable. Leave **Default model** blank to use the provider’s choice.

**Server default** uses `LECTURE_PROVIDER` (`codex`, `grok`, `claude`, `hermes` or `agy`). If it’s unset, Lecturepad uses Antigravity when available. The Studio Operator drawer uses Antigravity independently of the chat setting.

## Where your work lives

The desktop app starts a local server when you open it. Each user has a separate library.

| Platform | Library folder |
|---|---|
| Linux | `~/.local/share/Lecturepad/data` or `$XDG_DATA_HOME/Lecturepad/data` |
| Windows | `%LOCALAPPDATA%\Lecturepad\data` |
| macOS | `~/Library/Application Support/Lecturepad/data` |
| Source launcher | `data/` in the checkout |

Switching from a source checkout? Close the app, stop the old server and back up `data/`. Copy its contents into the empty library folder above, or set `LECTUREPAD_DATA_DIR` to the folder you already use. Run only one server per library. Browser preferences, including the theme, stay in the browser.

## Optional settings

- **Learning profile** tells the tutor what you’ve studied and how you like to learn. See [the example profile](profile.example.md).
- **Settings > Files** lets you add a PDF folder (`LECTURE_DOCUMENTS_DIR`) and a [Markdown roadmap](roadmap.example.md) (`LECTURE_ROADMAP_MD`). Uploaded PDFs work without a folder.
- **Settings > Integrations** has the weather widget and Spotify player. For weather, enter your city and coordinates. For Spotify, register `http://127.0.0.1:8765/api/spotify/callback` as the redirect URI in your Spotify developer app and enter the client ID in Lecturepad.
- For TikZ diagrams, install `pdflatex` and `pdf2svg` locally.

## Running from source

Use Python 3.10 or later. The server runs on the standard library. The optional `pypdf` dependency speeds up page counting and lets the roadmap use excerpts from PDFs.

```sh
git clone https://github.com/jjjon-the-great/lecture-pad.git
cd lecture-pad
python3 -m pip install -r requirements.txt
python3 server.py
```

Open [127.0.0.1:8765](http://127.0.0.1:8765). For a desktop window on Linux or macOS, install PySide6 and run `./lecture`. The launcher starts the server if needed. Use `./lecture --browser` for a browser tab or `./lecture --stop` to stop the background server. On Linux, `python3 packaging/linux/install-user.py` adds the checkout to your application menu.

### Working on the app

The desktop window lives in `desktop.py`. The server and web interface start in `server.py` and `index.html`. Look in `static/` for the JavaScript, styles and artwork. The gallery has 504 cover designs, including 24 for topics without a subject match.

Run `python3 -m unittest` for the backend tests and `node --test test_covers.cjs` for the gallery. See [packaging](packaging/README.md) for installer builds and releases.
