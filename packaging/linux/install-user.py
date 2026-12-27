#!/usr/bin/env python3
"""Register a development checkout in this user's Linux application menu."""
from pathlib import Path
import os
import sys

APP_ID = "io.github.jjjon_the_great.lecturepad"
ROOT = Path(__file__).resolve().parents[2]


def main():
    if not sys.platform.startswith("linux"):
        raise SystemExit("Use the native installer on Windows or macOS.")
    from PySide6.QtWebEngineWidgets import QWebEngineView  # noqa: F401

    share = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local/share")
    binary = Path.home() / ".local/bin/lecturepad"
    icon = share / "icons/hicolor/512x512/apps" / f"{APP_ID}.png"
    entry = share / "applications" / f"{APP_ID}.desktop"
    template = (ROOT / "packaging" / entry.name).read_text(encoding="utf-8")
    launcher = str(binary).replace("\\", "\\\\").replace('"', '\\"').replace(
        "$", "\\$").replace("`", "\\`").replace("%", "%%")
    text = template.replace("Exec=lecturepad", f'Exec="{launcher}"')
    links = {binary: ROOT / "lecture", icon: ROOT / "static/lecturepad.png"}
    for target, source in links.items():
        if (target.exists() or target.is_symlink()) and target.resolve() != source:
            raise SystemExit(f"Another file already uses {target}")
    if entry.is_symlink() or (entry.exists() and entry.read_text(encoding="utf-8") != text):
        raise SystemExit(f"Another desktop entry already uses {entry}")
    for target in (*links, entry):
        target.parent.mkdir(parents=True, exist_ok=True)
    for target, source in links.items():
        if not target.is_symlink():
            target.symlink_to(source)
    entry.write_text(text, encoding="utf-8")
    print(f"Registered Lecturepad in {entry}")


if __name__ == "__main__":
    main()
