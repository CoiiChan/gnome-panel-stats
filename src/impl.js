// Panel Stats — implementation loader (cache-busted by extension.js).
//
// Imported as `./impl.js?t=<token>`. Re-imports the panel widget with the same
// token so lib/indicator.js (and its sampler/draw deps) are re-evaluated from
// disk on every disable/enable.

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

let _indicator = null;

export async function enable(ext, token) {
    const {PanelStats} = await import(`./lib/indicator.js?t=${token}`);
    _indicator = new PanelStats(ext);
    Main.panel.addToStatusArea('panelstats', _indicator, 0, 'right');
}

export function disable() {
    if (_indicator) {
        _indicator.destroy();
        _indicator = null;
    }
}
