// Panel Stats — GNOME Shell extension entry point.
//
// IMPORTANT: this file is intentionally a thin, STABLE loader. GNOME (GJS)
// caches ES modules by file URL, so `gnome-extensions disable/enable` (or the
// D-Bus ReloadExtension) re-imports the SAME url and gets the cached module —
// editing a module's code would otherwise NOT take effect without logging out.
//
// To make development hot-reloadable WITHOUT a full session restart, every
// enable() re-imports the real implementation with a fresh cache-busting query
// token, and propagates that token down the module chain
// (impl -> lib/indicator -> lib/sampler & lib/draw). All of those are then
// re-evaluated from disk on each disable/enable.
//
// => Do NOT put logic here. Changes to extension.js itself still need a full
//    shell restart (its URL is fixed and cached). Keep it a stable loader.

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import GLib from 'gi://GLib';

export default class PanelStatsExtension extends Extension {
    async enable() {
        // Fresh token per enable -> cache-busts the whole implementation chain.
        const token = `${GLib.get_monotonic_time()}-${Date.now()}`;
        globalThis.__PANELSTATS_TOKEN__ = token;
        try {
            this._impl = await import(`./impl.js?t=${token}`);
            await this._impl.enable(this, token);
        } catch (e) {
            logError(e, 'Panel Stats: failed to load implementation');
        }
    }

    disable() {
        try {
            this._impl?.disable?.(this);
        } catch (e) {
            logError(e, 'Panel Stats: failed to unload implementation');
        }
        this._impl = null;
    }
}
