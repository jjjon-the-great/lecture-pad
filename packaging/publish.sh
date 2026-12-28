#!/usr/bin/env bash
# Run from the release workflow, after signing and verifying the Linux packages.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $# == 1 && ( $1 == --dry-run || $1 == --publish ) ]]
[[ ${VERSION:?} =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
tag="v$VERSION"
repo="repos/${GITHUB_REPOSITORY:?}"
assets="$PWD/out/assets"
index="$PWD/out/repository/rpm/repodata"

mkdir "$assets"
gh run download "$GITHUB_RUN_ID" -D out/native --pattern 'lecturepad-macos-*' --pattern 'lecturepad-windows-*'
for suffix in windows-x64.exe macos-arm64.dmg macos-x86_64.dmg; do
    cp out/native/*/"Lecturepad-$VERSION-$suffix" "$assets/"
done
cp out/repository/apt/{InRelease,Packages,lecturepad_all.deb} out/repository/rpm/lecturepad.noarch.rpm "$assets/"
(
    cd "$assets"
    for file in *; do test -s "$file"; done
    sha256sum *.exe *.dmg *.deb *.rpm > SHA256SUMS
    sha256sum -c SHA256SUMS
    sha256sum * | sort > ../expected
)

# Prepare the small DNF commit on the current main branch, even for an annotated tag.
main="$PWD/out/main"
git fetch --no-tags origin main
git worktree add --detach "$main" FETCH_HEAD
path=packaging/linux/rpm/repodata
test -s "$index/repomd.xml.asc"
git -C "$main" rm -r -- "$path"
mkdir -p "$main/$path"
cp -R "$index/." "$main/$path/"
git -C "$main" add -- "$path"
git -C "$main" diff --cached --check
git -C "$main" diff --cached --stat
if [[ $1 == --dry-run ]]; then
    echo "Dry run complete. No release or repository changes were published."
    exit 0
fi

test "$GITHUB_REF" = "refs/tags/$tag"
git fetch --no-tags origin "$GITHUB_REF"
test "$(git rev-parse 'FETCH_HEAD^{commit}')" = "$(git rev-parse HEAD)"
latest=$(gh api "$repo/releases/latest" --jq .tag_name)
if ! dpkg --compare-versions "$VERSION" ge "${latest#v}"; then
    echo "Refusing to roll back $latest to $tag." >&2
    exit 1
fi

# A retry can finish its draft or repair DNF after a successful publication.
# Never replace a public installer.
if ! release=$(gh release view "$tag" --json databaseId,isDraft); then
    release=$(gh api --method POST "$repo/releases" -f tag_name="$tag" -F draft=true \
        --jq '{databaseId: .id, isDraft: .draft}')
fi
id=$(jq -er .databaseId <<< "$release")
draft=$(jq -r .isDraft <<< "$release")
if [[ $draft == true ]]; then
    gh release upload "$tag" "$assets"/* --clobber
fi

gh api "$repo/releases/$id" --jq '.assets[] | [.digest, .name] | @tsv' \
    | sed 's/^sha256://;s/\t/  /' | sort > out/uploaded
diff -u out/expected out/uploaded
if [[ $draft == true ]]; then
    gh api --method PATCH "$repo/releases/$id" -F draft=false -f make_latest=true --jq .html_url
fi
test "$(gh api "$repo/releases/latest" --jq .tag_name)" = "$tag"

# The release now serves APT and the RPM. Push only the signed DNF index.
if ! git -C "$main" diff --cached --quiet; then
    git -C "$main" config user.name 'github-actions[bot]'
    git -C "$main" config user.email '41898282+github-actions[bot]@users.noreply.github.com'
    git -C "$main" commit -m "Update the DNF index for Lecturepad $VERSION"
    gh auth setup-git
    # A source commit may have landed during the installer upload.
    git -C "$main" fetch --no-tags origin main
    git -C "$main" rebase FETCH_HEAD
    git -C "$main" push origin HEAD:refs/heads/main
fi
