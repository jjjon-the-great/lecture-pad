# Lecturepad release builds

The desktop entry point is `desktop.py`. A source checkout can run it with Python 3.10+ and PySide6. Use `./lecture` on Linux or macOS to share the checkout's existing server and library. To exercise the native window, local server, app icon, samples and theme grid in a temporary profile without fetching remote content, run `python3 desktop.py --self-test`.

## Build installers

From a clean, reviewed commit, dispatch **Desktop installers** in GitHub Actions with a numeric version such as `0.1.0`. The workflow runs tests, then produces Windows x64, Apple Silicon, Intel Mac and Linux artifacts. It has read-only repository access. The Windows and macOS jobs run the frozen app's self-test before packaging.

To build on a Windows or macOS host with Python 3.12, run these commands from the repository root. Windows needs Inno Setup 6. macOS uses the native architecture and requires Xcode Command Line Tools.

```sh
python -m pip install -r packaging/native/requirements.txt
python packaging/native/build.py 0.1.0
```

The Windows installer is per user. The macOS image contains an application and an Applications shortcut. These builds have no publisher certificate or Apple notarization. To regenerate the icons from the web mark, run `python packaging/icons/render.py` with PySide6 installed.

## Publish Linux updates

Build on a Linux release machine with Bash, dpkg-deb, rpmbuild, rpmsign, createrepo_c, GNU coreutils and GnuPG. Use a clean `out/` directory. Run these from the repository root.

```sh
bash packaging/linux/build.sh 0.1.0
bash packaging/linux/index.sh
```

The index script requires the signing key matching [lecturepad.asc](linux/lecturepad.asc) in `$GNUPGHOME` (default `~/.local/share/lecturepad-packaging/gnupg`). Keep that directory private and backed up separately. The script signs the RPM, builds a signed DNF repository and signs the APT Release metadata covering the DEB. It refuses to replace an existing index. Verify the signatures before publishing.

Publish the generated `out/repository/apt` and `out/repository/rpm` directories at the root of the separate `linux-packages` branch. Replace only generated files in a clean worktree and push normally. The client configurations live on `main`. The CI Linux artifact is an unsigned build check.

## Stage and publish

Dispatch **Stage desktop release** on main with the numeric version, the successful **Desktop installers** run ID and the full commit ID of the published `linux-packages` branch. The workflow verifies the signed Linux files, collects both DMGs and the EXE, calculates SHA-256 checksums and creates a draft release tied to the tested code. Review the assets, then publish the draft in GitHub Releases. Keep prior versions available through release tags.

The DEB and RPM use distribution-provided Python, PySide6, Qt WebEngine and pypdf. They ship the same application files and never include the build machine's profiles, provider credentials or library.
