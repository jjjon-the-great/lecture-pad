#!/usr/bin/env python3
"""Build the native Lecturepad installer on Windows or macOS.

Run from the repository root: python packaging/native/build.py VERSION
"""
import os
import platform
import plistlib
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path.cwd().resolve()
NAME = "Lecturepad"


def run(*args):
    print("+", subprocess.list2cmdline([str(a) for a in args]), flush=True)
    subprocess.run([str(a) for a in args], check=True, cwd=ROOT)


def main():
    if len(sys.argv) != 2 or not re.fullmatch(r"\d+(?:\.\d+){1,3}", sys.argv[1]):
        raise SystemExit("Usage: python packaging/native/build.py VERSION (numeric, 2–4 components)")
    version = sys.argv[1]
    system = platform.system()
    machine = platform.machine().lower()
    if system == "Windows" and machine in ("amd64", "x86_64"):
        platform_tag, icon = "windows-x64", "lecturepad.ico"
    elif system == "Darwin" and machine in ("arm64", "x86_64"):
        platform_tag, icon = f"macos-{machine}", "lecturepad.icns"
    else:
        raise SystemExit(f"Unsupported build platform: {system} {machine}")

    assets = [ROOT / p for p in ("static", "index.html", "profile.example.md", "roadmap.example.md")]
    icon_path = ROOT / "packaging" / "icons" / icon
    inputs = [ROOT / "desktop.py", ROOT / "server.py", icon_path, *assets]
    missing = [str(p) for p in inputs if not p.exists()]
    if missing:
        raise SystemExit("Missing build inputs: " + ", ".join(missing))
    out = ROOT / "out"
    out.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="lecturepad-build-") as tmp:
        temp = Path(tmp)
        dist = temp / "dist"
        command = [sys.executable, "-m", "PyInstaller", "--noconfirm", "--clean", "--onedir", "--windowed", "--name", NAME, "--icon", icon_path, "--distpath", dist, "--workpath", temp / "work", "--specpath", temp / "spec"]
        for asset in assets:
            command.extend(["--add-data", f"{asset}{os.pathsep}{asset.name if asset.is_dir() else '.'}"])
        if system == "Darwin":
            command.extend(["--osx-bundle-identifier", "com.github.jjjon-the-great.lecturepad"])
        command.append(ROOT / "desktop.py")
        run(*command)
        if system == "Windows":
            app_dir = dist / NAME
            run(app_dir / f"{NAME}.exe", "--self-test")
            iscc = shutil.which("ISCC.exe") or shutil.which("iscc")
            if not iscc:
                candidate = Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Inno Setup 6" / "ISCC.exe"
                if candidate.is_file():
                    iscc = str(candidate)
            if not iscc:
                raise SystemExit("Inno Setup 6 compiler ISCC.exe not found")
            run(iscc, f"/DAppVersion={version}", f"/DAppFiles={app_dir}", f"/DIconFile={icon_path}", f"/DArtifactDir={out}", f"/DOutputBaseFilename={NAME}-{version}-{platform_tag}", ROOT / "packaging" / "native" / "windows.iss")
        else:
            app = dist / f"{NAME}.app"
            plist = app / "Contents" / "Info.plist"
            with plist.open("rb") as f:
                info = plistlib.load(f)
            info["CFBundleShortVersionString"] = version
            info["CFBundleVersion"] = version
            with plist.open("wb") as f:
                plistlib.dump(info, f, sort_keys=False)
            run("codesign", "--force", "--deep", "--sign", "-", app)
            run(app / "Contents" / "MacOS" / NAME, "--self-test")
            staging = temp / "dmg"
            staging.mkdir()
            shutil.copytree(app, staging / app.name, symlinks=True)
            (staging / "Applications").symlink_to("/Applications")
            output = out / f"{NAME}-{version}-{platform_tag}.dmg"
            if output.exists():
                output.unlink()
            run("hdiutil", "create", "-volname", NAME, "-srcfolder", staging, "-format", "UDZO", output)
    print(f"Built {NAME} {version} for {platform_tag}")


if __name__ == "__main__":
    main()
