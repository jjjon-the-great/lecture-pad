# Releasing Lecturepad

## Publish a version

Push a new tag in the form `vMAJOR.MINOR.PATCH`. These commands release the current commit on `main` as 0.1.2.

```sh
git push origin main
git tag -a v0.1.2 -m "Lecturepad 0.1.2"
git push origin v0.1.2
```

Check the [release run](https://github.com/jjjon-the-great/lecture-pad/actions/workflows/release.yml). The tag determines the version and the exact commit to build. A normal branch push, a tag deletion or a prerelease tag such as `v0.1.2-rc1` won’t publish anything.

The workflow runs the tests and builds Windows x64, Apple Silicon, Intel Mac, DEB and RPM packages. It signs the RPM and the APT and DNF indexes, then checks the signatures with [lecturepad.asc](linux/lecturepad.asc). It compares the uploaded files with their SHA-256 checksums before publishing the draft. The release title and description stay empty. [Installation instructions](../README.md#install) live in the README.

APT reads `InRelease` and `Packages` from the latest release. Once the RPM is public, the workflow commits the signed DNF index to `packaging/linux/rpm/repodata/` on `main`. Both package managers download the installers from GitHub Releases.

## Test or retry

To test all five builds, signing and release assembly without publishing, run **Release Lecturepad** manually on `main`. Enter the version without the `v`. The same test is available from the terminal.

```sh
gh workflow run release.yml --ref main -f version=0.1.2
```

For just the builds, run **Desktop installers** manually. That workflow uploads the builds to Actions for testing.

If GitHub can’t assign a runner, the workflow retries that job once. If it still fails or an upload stops, choose **Re-run failed jobs** on the original run. The publisher can finish a draft or retry a failed DNF push using the original files. It won’t replace published files or move the latest release back to an older version. Use a new tag for a code change.

## Signing and access

The repository secret `LECTUREPAD_GPG_PRIVATE_KEY` holds the ASCII-armored private key for the Linux packages. The release workflow passes it only to the signing step. Keep a private backup and limit who can change workflows. The publishing job needs permission to create releases and push the DNF index to `main`.

The Windows installer is unsigned. The Mac app uses an ad hoc signature and isn’t notarized.

## Local builds

Run `python3 desktop.py --self-test` with PySide6 installed to check the desktop window in a temporary library. Run `python3 packaging/icons/render.py` to regenerate the icons.

On Windows, install Inno Setup 6. On macOS, install Xcode Command Line Tools. Use Python 3.12 and run the following from the repository root. The Mac build uses the host processor architecture.

```sh
python -m pip install -r packaging/native/requirements.txt
python packaging/native/build.py 0.1.2
```

On Linux, start with an empty `out/` directory. The build uses Bash, dpkg-deb, rpmbuild and GNU coreutils. Signing also requires rpmsign, createrepo_c and GnuPG. Set `GNUPGHOME` to the keyring that holds the signing key. The default is `~/.local/share/lecturepad-packaging/gnupg`.

```sh
version=0.1.2
bash packaging/linux/build.sh "$version"
bash packaging/linux/index.sh
bash packaging/linux/verify.sh "$version"
```

The signed packages and indexes are in `out/repository/`.
