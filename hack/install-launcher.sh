#!/usr/bin/env bash
#
# Install the Panel Stats app icon (all standard sizes) and a desktop launcher
# so you can click it to (re)open/re-enable the extension after "Quit".
#
set -euo pipefail

UUID="panelstats@coiichan"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC_ICON="$ROOT/assets/icon.png"

ICON_NAME="panelstats"
ICON_ROOT="$HOME/.local/share/icons/hicolor"
APP_DIR="$HOME/.local/share/panel-stats"
DESKTOP_DIR="$HOME/.local/share/applications"
LAUNCHER="$APP_DIR/panel-stats.sh"

if [ ! -f "$SRC_ICON" ]; then
    echo "error: icon not found: $SRC_ICON" >&2
    exit 1
fi

# 1) Icon at all standard sizes ------------------------------------------------
# Prefer ImageMagick; fall back to a single 256px copy if unavailable.
conv=""
for c in magick convert; do command -v "$c" >/dev/null 2>&1 && conv="$c" && break; done

echo ">> installing icon ($ICON_NAME) into $ICON_ROOT"
for s in 16 22 24 32 48 64 96 128 192 256 512; do
    dir="$ICON_ROOT/${s}x${s}/apps"
    mkdir -p "$dir"
    if [ "$conv" = "magick" ]; then
        magick "$SRC_ICON" -resize "${s}x${s}" -strip "$dir/$ICON_NAME.png"
    elif [ "$conv" = "convert" ]; then
        convert "$SRC_ICON" -resize "${s}x${s}" -strip "$dir/$ICON_NAME.png"
    else
        # last-resort: only produce 256 using python if present
        if [ "$s" = "256" ] && command -v python3 >/dev/null 2>&1; then
            python3 - "$SRC_ICON" "$dir/$ICON_NAME.png" <<'PY'
import sys
from PIL import Image
Image.open(sys.argv[1]).resize((256,256), Image.LANCZOS).save(sys.argv[2])
PY
        fi
    fi
done
command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -q -t -f "$ICON_ROOT" 2>/dev/null || true

# 2) Launcher script (enable the extension, then open its Preferences) ---------
echo ">> installing launcher script $LAUNCHER"
mkdir -p "$APP_DIR"
cat > "$LAUNCHER" <<EOF
#!/usr/bin/env bash
# Re-open Panel Stats: make sure the extension is enabled (this also clears the
# disabled-extensions blocklist), then show its Preferences window.
UUID="$UUID"
gnome-extensions enable "\$UUID" >/dev/null 2>&1 || true
for _ in 1 2 3 4 5 6 7 8; do
    gnome-extensions info "\$UUID" 2>/dev/null | grep -q "ACTIVE" && break
    sleep 0.25
done
exec gnome-extensions prefs "\$UUID"
EOF
chmod +x "$LAUNCHER"

# 3) Desktop entry -------------------------------------------------------------
echo ">> installing desktop entry"
mkdir -p "$DESKTOP_DIR"
cat > "$DESKTOP_DIR/panel-stats.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Panel Stats
Name[zh_CN]=Panel Stats 系统监视
Comment=Re-open the Panel Stats top-bar system monitor
Comment[zh_CN]=重新打开顶栏系统监视（Panel Stats）
Exec=$LAUNCHER
Icon=$ICON_NAME
Terminal=false
StartupNotify=false
Categories=Utility;
Keywords=stats;cpu;gpu;ram;vram;network;monitor;system;
EOF
chmod +x "$DESKTOP_DIR/panel-stats.desktop"
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$DESKTOP_DIR" >/dev/null 2>&1 || true

echo ">> done."
echo "   Icon:    $ICON_ROOT/<size>/apps/$ICON_NAME.png"
echo "   Launcher: $DESKTOP_DIR/panel-stats.desktop  (Exec -> $LAUNCHER)"
echo "   Search 'Panel Stats' in the app grid to open it."
