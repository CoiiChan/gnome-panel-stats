#!/usr/bin/env bash
#
# Panel Stats — one-step installer.
#
# Installs the GNOME Shell extension, then creates the app icon + a desktop
# launcher ("Panel Stats" in your app grid) so you can reopen it after "Quit".
#
set -euo pipefail

UUID="panelstats@coiichan"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC_DIR="$ROOT/src"
DEST="$HOME/.local/share/gnome-shell/extensions/$UUID"

if [ ! -f "$SRC_DIR/metadata.json" ]; then
    echo "error: cannot find extension source at $SRC_DIR" >&2
    exit 1
fi

echo ">> installing extension to $DEST"
rm -rf "$DEST"
mkdir -p "$DEST"
cp -r "$SRC_DIR/." "$DEST/"
glib-compile-schemas "$DEST/schemas"

echo ">> enabling $UUID"
gnome-extensions enable "$UUID" 2>/dev/null \
    || echo "   (could not enable live; it will load after you log out and back in)"

echo ">> creating app icon + launcher"
if [ -x "$ROOT/hack/install-launcher.sh" ] && [ -f "$ROOT/assets/icon.png" ]; then
    "$ROOT/hack/install-launcher.sh" || echo "   (launcher setup skipped)"
else
    echo "   (assets/icon.png or hack/install-launcher.sh missing; skipped)"
fi

cat <<EOF

Done.

- On Wayland a newly installed extension cannot hot-load: log out and log back in
  (or reboot) once to activate the top-bar widget.
- After that, open settings with:  gnome-extensions prefs $UUID
- If you pick "Quit" from the widget menu, reopen it from the app grid:
  search "Panel Stats" and click the icon.

EOF
