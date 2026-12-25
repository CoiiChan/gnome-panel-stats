#!/usr/bin/env bash
#
# Dev hot-reload: sync src/ to the installed extension and reload it WITHOUT
# logging out. Works because extension.js is a stable loader that re-imports the
# implementation with a fresh cache-busting token on every enable().
#
# Reloading an extension on GNOME means disable + enable, but those are async and
# go through two gsettings lists (`enabled-extensions` and `disabled-extensions`).
# Doing them too fast can leave the extension on the `disabled-extensions`
# blocklist (then it never shows). So we wait for INACTIVE, then enable and wait
# for ACTIVE, retrying a few times.
#
# Only extension.js and prefs.js are fixed loaders — changes to those (and to the
# gschema) still need a full session restart.
#
set -euo pipefail

UUID="panelstats@coiichan"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="$ROOT/src"
DEST="$HOME/.local/share/gnome-shell/extensions/$UUID"

is_state() { gnome-extensions info "$UUID" 2>/dev/null | grep -q "状态: $1\|State: $1"; }

echo ">> syncing $SRC -> $DEST"
rm -rf "$DEST"; mkdir -p "$DEST"; cp -r "$SRC/." "$DEST/"
glib-compile-schemas "$DEST/schemas"

echo ">> disabling (waiting until INACTIVE)"
gnome-extensions disable "$UUID" 2>/dev/null || true
for _ in $(seq 1 40); do is_state INACTIVE && break; sleep 0.2; done

echo ">> enabling (this also clears the disabled-extensions blocklist)"
for _ in $(seq 1 12); do
    gnome-extensions enable "$UUID" 2>/dev/null || true
    sleep 0.5
    if is_state ACTIVE; then
        echo ">> done: $UUID is ACTIVE"
        exit 0
    fi
done

echo ">> WARN: not ACTIVE after retries. Diagnostics:"
echo "   enabled  = $(gsettings get org.gnome.shell enabled-extensions)"
echo "   disabled = $(gsettings get org.gnome.shell disabled-extensions)"
gnome-extensions info "$UUID" 2>&1 | sed -n '1,12p'
echo "   Try: gnome-extensions enable $UUID"
exit 1
