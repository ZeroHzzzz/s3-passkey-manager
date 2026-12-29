#!/bin/sh
set -eu

appimage=${1:-}
if [ -z "$appimage" ] || [ ! -f "$appimage" ]; then
    echo "usage: $0 /path/to/S3.Passkey.Manager_*.AppImage" >&2
    exit 2
fi

data_dir=${XDG_DATA_HOME:-$HOME/.local/share}
prefix=$HOME/.local/opt/s3-passkey-manager
bin_dir=$HOME/.local/bin

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

cp "$appimage" "$tmp/app.AppImage"
chmod +x "$tmp/app.AppImage"
(cd "$tmp" && ./app.AppImage --appimage-extract >/dev/null)

rm -rf "$prefix"
mkdir -p "$prefix" "$bin_dir" "$data_dir/applications"
cp -a "$tmp/squashfs-root/." "$prefix/"

cat >"$bin_dir/s3-passkey-manager" <<EOF
#!/bin/sh
exec "$prefix/AppRun" "\$@"
EOF
chmod +x "$bin_dir/s3-passkey-manager"

for size in 32x32 128x128 256x256@2; do
    icon="$prefix/usr/share/icons/hicolor/$size/apps/s3-passkey-manager.png"
    [ -f "$icon" ] || continue
    install -Dm644 "$icon" "$data_dir/icons/hicolor/$size/apps/s3-passkey-manager.png"
done

cat >"$data_dir/applications/s3-passkey-manager.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=S3 Passkey Manager
Comment=Manage pico-fido firmware, backups, and resident passkeys
Exec="$bin_dir/s3-passkey-manager"
Icon=s3-passkey-manager
Terminal=false
Categories=Utility;Security;
Keywords=passkey;fido2;pico-fido;esp32;
StartupWMClass=s3-passkey-manager
EOF

command -v update-desktop-database >/dev/null 2>&1 &&
    update-desktop-database "$data_dir/applications" >/dev/null 2>&1 || true
command -v gtk-update-icon-cache >/dev/null 2>&1 &&
    gtk-update-icon-cache -f -t "$data_dir/icons/hicolor" >/dev/null 2>&1 || true
command -v kbuildsycoca6 >/dev/null 2>&1 &&
    kbuildsycoca6 --noincremental >/dev/null 2>&1 || true

echo "installed to $prefix"
echo "run: s3-passkey-manager"
echo "device permissions: install udev/99-picokey.rules (see README)"
