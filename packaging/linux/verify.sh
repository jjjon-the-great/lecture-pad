#!/usr/bin/env bash
# Check the files that APT and DNF clients will trust, using only the public key.
set -euo pipefail
cd "$(dirname "$0")/../.."
version=${1:?Expected package version}
verify=$(mktemp -d)
trap 'rm -rf "$verify"' EXIT
gpg --dearmor < packaging/linux/lecturepad.asc > "$verify/keyring.gpg"
mkdir "$verify/rpmdb"
rpmkeys --dbpath "$verify/rpmdb" --import packaging/linux/lecturepad.asc

cd out/repository/apt
gpgv --keyring "$verify/keyring.gpg" --output "$verify/Release" InRelease
awk '$3=="Packages" {print $1 "  Packages"}' "$verify/Release" | sha256sum -c -
grep -Fx "Version: $version" Packages
grep -Fx 'Filename: lecturepad_all.deb' Packages
awk '$1=="SHA256:" {print $2 "  lecturepad_all.deb"}' Packages | sha256sum -c -
test "$(dpkg-deb -f lecturepad_all.deb Package)" = lecturepad
test "$(dpkg-deb -f lecturepad_all.deb Version)" = "$version"

cd ../rpm
gpgv --keyring "$verify/keyring.gpg" repodata/repomd.xml.asc repodata/repomd.xml
rpmkeys --dbpath "$verify/rpmdb" --checksig -v lecturepad.noarch.rpm | tee "$verify/signatures"
grep -Ei 'signature.*: OK' "$verify/signatures"
test "$(rpm --dbpath "$verify/rpmdb" -qp --qf '%{NAME}-%{VERSION}' lecturepad.noarch.rpm)" = "lecturepad-$version"
