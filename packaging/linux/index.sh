#!/usr/bin/env bash
# Sign a pair of locally built packages and create the linux-packages branch contents.
# The private key stays on the release machine. Only the public certificate is tracked.
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${GNUPGHOME:=$HOME/.local/share/lecturepad-packaging/gnupg}"
export GNUPGHOME
test -d "$GNUPGHOME" || { echo "Signing key directory missing" >&2; exit 1; }
key=$(gpg --batch --with-colons --show-keys packaging/linux/lecturepad.asc | awk -F: '$1=="fpr" && !found {print $10; found=1}')
test -n "$key"
gpg --batch --list-secret-keys "$key" >/dev/null
version=$(dpkg-deb -f out/lecturepad_all.deb Version)
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
[[ $(rpm -qp --qf '%{VERSION}' out/lecturepad.noarch.rpm) == "$version" ]]
repo=$PWD/out/repository
if [[ -e $repo ]]; then
    echo "Move out/repository aside before generating another index." >&2
    exit 1
fi
mkdir -p "$repo/apt" "$repo/rpm"
sign=(gpg --batch --local-user "$key" --digest-algo SHA256)
rpmsign --define "_gpg_name $key" --define "_openpgp_sign_id $key" --addsign out/lecturepad.noarch.rpm
cp out/lecturepad.noarch.rpm "$repo/rpm/lecturepad-$version.noarch.rpm"
createrepo_c --checksum sha256 "$repo/rpm"
"${sign[@]}" --armor --detach-sign "$repo/rpm/repodata/repomd.xml"
gpg --verify "$repo/rpm/repodata/repomd.xml.asc" "$repo/rpm/repodata/repomd.xml"

deb="lecturepad_${version}_all.deb"
cp out/lecturepad_all.deb "$repo/apt/$deb"
cd "$repo/apt"
{
    dpkg-deb -f "$deb"
    echo "Filename: $deb"
    echo "Size: $(stat -c %s "$deb")"
    echo "SHA256: $(sha256sum "$deb" | cut -d' ' -f1)"
    echo
} > Packages
gzip -9cn Packages > Packages.gz
{
    echo "Origin: Lecturepad"
    echo "Label: Lecturepad"
    echo "Date: $(LC_ALL=C date -Ru)"
    echo "SHA256:"
    for index in Packages Packages.gz; do
        printf ' %s %s %s\n' "$(sha256sum "$index" | cut -d' ' -f1)" "$(stat -c %s "$index")" "$index"
    done
} > Release
"${sign[@]}" --clear-sign --output InRelease Release
"${sign[@]}" --armor --detach-sign --output Release.gpg Release
gpg --verify InRelease
