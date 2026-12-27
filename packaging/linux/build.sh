#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 || ! $1 =~ ^[0-9]+(\.[0-9]+)*([~+][A-Za-z0-9.]+)?$ ]]; then
  echo "Usage: bash packaging/linux/build.sh VERSION (e.g. 0.1.0)" >&2
  exit 2
fi
version=$1
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
out="$root/out"
for cmd in dpkg-deb rpmbuild install find; do
  command -v "$cmd" >/dev/null || { echo "Missing required command: $cmd" >&2; exit 1; }
done
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
stage="$work/stage"
app="$stage/usr/share/lecturepad"
install -d "$app/static" "$stage/usr/bin" "$stage/usr/share/applications" "$stage/usr/share/icons/hicolor/512x512/apps"
for file in desktop.py server.py agent_cli.py config.py documents_library.py job_manager.py llm_backend.py roadmap_bridge.py spotify_bridge.py studio_bridge.py index.html profile.example.md roadmap.example.md README.md; do
  install -m 644 "$root/$file" "$app/$file"
done
# Include known web asset formats only; never follow symlinks or copy dotfiles.
while IFS= read -r -d '' file; do
  relative=${file#"$root/static/"}
  case "/$relative/" in */.*|*/__pycache__/*|*/node_modules/*|*/test/*|*/tests/*) continue ;; esac
  case "$relative" in *.svg|*.png|*.jpg|*.jpeg|*.webp|*.gif|*.ico|*.css|*.js|*.html|*.md|*.LICENSE|*.woff|*.woff2|*.ttf) ;; *) continue ;; esac
  install -D -m 644 "$file" "$app/static/$relative"
done < <(find "$root/static" -type f -print0)
cat > "$stage/usr/bin/lecturepad" <<'LAUNCHER'
#!/bin/sh
exec /usr/bin/python3 -B /usr/share/lecturepad/desktop.py "$@"
LAUNCHER
chmod 755 "$stage/usr/bin/lecturepad"
id=io.github.jjjon_the_great.lecturepad
install -m 644 "$root/packaging/$id.desktop" "$stage/usr/share/applications/$id.desktop"
install -m 644 "$root/static/lecturepad.png" "$stage/usr/share/icons/hicolor/512x512/apps/$id.png"
mkdir -p "$out" "$stage/DEBIAN"
cat > "$stage/DEBIAN/control" <<CONTROL
Package: lecturepad
Version: $version
Section: education
Priority: optional
Architecture: all
Maintainer: Lecturepad maintainers <jjjon-the-great@users.noreply.github.com>
Depends: python3 (>= 3.10), python3-pyside6.qtwebenginewidgets, python3-pyside6.qtwebenginecore, python3-pyside6.qtwidgets, python3-pyside6.qtgui, python3-pyside6.qtcore, python3-pyside6.qtnetwork, python3-pypdf
Description: Lecturepad desktop application
CONTROL
dpkg-deb -Zgzip -z6 --root-owner-group --build "$stage" "$out/lecturepad_all.deb"
rm -rf "$stage/DEBIAN"
# RPM Version cannot contain a tilde or plus in a portable spec; encode these in Release.
rpm_version=${version%%[~+]*}
rpm_release=1
if [[ $version != "$rpm_version" ]]; then
  suffix=${version#"$rpm_version"}
  rpm_release="0.${suffix:1}"
fi
mkdir -p "$work/rpm"/{BUILD,BUILDROOT,RPMS,SOURCES,SPECS,SRPMS}
cat > "$work/rpm/SPECS/lecturepad.spec" <<SPEC
Name: lecturepad
Version: $rpm_version
Release: $rpm_release
Summary: Lecturepad desktop application
License: LicenseRef-Lecturepad
BuildArch: noarch
Requires: python3 >= 3.10
Requires: python3-pyside6
Requires: qt6-qtwebengine
Requires: python3-pypdf
%description
Lecturepad desktop application.
%install
mkdir -p %{buildroot}
cp -a "$stage/." "%{buildroot}/"
%files
/usr/bin/lecturepad
/usr/share/lecturepad
/usr/share/applications/$id.desktop
/usr/share/icons/hicolor/512x512/apps/$id.png
SPEC
rpmbuild --define "_tmppath $work" --define "_topdir $work/rpm" --define '_build_id_links none' -bb "$work/rpm/SPECS/lecturepad.spec"
install -m 644 "$work/rpm/RPMS/noarch/lecturepad-$rpm_version-$rpm_release.noarch.rpm" "$out/lecturepad.noarch.rpm"
printf 'Built %s and %s\n' "$out/lecturepad_all.deb" "$out/lecturepad.noarch.rpm"
