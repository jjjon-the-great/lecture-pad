# Building Lecturepad

Run `python3 desktop.py --self-test` to check the window, icon, local server and study desk. The test uses a temporary library and blocks external requests. It needs Python 3.10 or later and PySide6.

## Windows and macOS

Run **Desktop installers** in GitHub Actions on `main`. Enter the version without the `v`, for example `0.1.0`. Keep the run ID and commit SHA. Each runner starts its copy of Lecturepad before packaging it.

To build locally, use Python 3.12 with Inno Setup 6 on Windows or Xcode Command Line Tools on macOS. The Mac build uses the host processor architecture.

```sh
python -m pip install -r packaging/native/requirements.txt
python packaging/native/build.py 0.1.0
```

Run `python packaging/icons/render.py` with PySide6 installed to regenerate the app icons.

## Linux

Check out the commit that passed **Desktop installers**. On Linux, use Bash, dpkg-deb, rpmbuild, rpmsign, createrepo_c, GNU coreutils and GnuPG. Start with an empty `out/` directory. The Linux packages built in CI are unsigned and only used for testing.

Set `GNUPGHOME` to the directory holding the private key for [lecturepad.asc](linux/lecturepad.asc). The default is `~/.local/share/lecturepad-packaging/gnupg`. Keep a private backup of this directory.

```sh
version=0.1.0
bash packaging/linux/build.sh "$version"
bash packaging/linux/index.sh
```

Use the files under `out/repository/`. The script signs the RPM there and signs both package indexes. APT reads `InRelease` and `Packages` from the latest release. DNF reads `repodata/` from `main` and downloads the RPM from the release named in the index.

## Publish a release

Create a draft from the same commit and upload the Linux files. Leave the title and description empty. Installation instructions belong in the [README](../README.md#install).

```sh
gh api --method POST 'repos/{owner}/{repo}/releases' \
  -f tag_name="v$version" -f target_commitish="$(git rev-parse HEAD)" -F draft=true
gh release upload "v$version" out/repository/apt/{InRelease,Packages,lecturepad_all.deb} \
  out/repository/rpm/lecturepad.noarch.rpm
```

Run **Stage desktop release** on `main` with the version and the **Desktop installers** run ID. It checks the draft's commit, verifies the Linux packages and adds the EXE, both DMGs and `SHA256SUMS`. Review the files and publish the draft as the latest release.

Once the RPM is public, replace `packaging/linux/rpm/repodata/` on `main` with `out/repository/rpm/repodata/`. Commit that directory and push. Keep the installers on GitHub Releases.
