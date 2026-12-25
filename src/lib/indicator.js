// The top-panel widget for Panel Stats.
//
// Renders compact "small text + small widget" groups in the GNOME top bar,
// modelled on exelban/stats:
//
//   CPU 45% [sparkline]   GPU 30% [sparkline]   VRAM 88% [bar]   RAM 67% [bar]   ↓24K ↑23K
//
// CPU and GPU use stats-style line-chart sparklines (custom colors); RAM and
// VRAM use small fill bars; network is a compact ↓down ↑up text readout.

import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

// Cache-busted imports (token set by extension.js) so edits to these modules
// reload on disable/enable without a full session restart.
const _tok = globalThis.__PANELSTATS_TOKEN__ || String(Date.now());
const _gtype = _tok.replace(/[^0-9A-Za-z]/g, '');
const {CpuSampler, MemSampler, NetSampler, GpuSampler, bytesHuman} =
    await import(`./sampler.js?t=${_tok}`);
const {SparkArea, BarArea, parseColor} = await import(`./draw.js?t=${_tok}`);
const i18n = await import(`./i18n.js?t=${_tok}`);

const PANEL_NAME = 'panelstats';

// Metric definitions. kind: 'spark' (line chart) | 'bar' (fill) | 'text'.
function metricDefs(settings) {
    const gpuName = (settings.get_string('gpu-label') || 'GPU').replace(/\\n|\n/g, '');
    return [
        {id: 'cpu', name: 'CPU', displayName: 'CPU', kind: 'spark', colorKey: 'cpu-color', showKey: 'show-cpu'},
        {id: 'gpu', name: 'GPU', displayName: gpuName, kind: 'spark', colorKey: 'gpu-color', showKey: 'show-gpu'},
        {id: 'vram', name: 'VRAM', displayName: 'VRAM', kind: 'bar', colorKey: 'vram-color', showKey: 'show-vram'},
        {id: 'ram', name: 'RAM', displayName: 'RAM', kind: 'bar', colorKey: 'ram-color', showKey: 'show-ram'},
        {id: 'net', name: 'NET', displayName: 'NET', kind: 'text', colorKey: null, showKey: 'show-net'},
    ];
}

function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export const PanelStats = GObject.registerClass({GTypeName: `PanelStatsIndicator${_gtype}`},
class PanelStats extends PanelMenu.Button {
    _init(extension) {
        super._init(0.0, 'Panel Stats');

        this._ext = extension;
        this._settings = extension.getSettings();

        this._cpu = new CpuSampler();
        this._mem = new MemSampler();
        this._net = new NetSampler();
        this._gpu = new GpuSampler();

        this._groups = {};
        this._timeoutId = 0;

        this._buildUI();
        this._applySettings();
        this._settingsChangedId = this._settings.connect(
            'changed', () => this._applySettings());

        this._startTimer();
        this._tick();
    }

    _graphSize() {
        return [
            Math.max(16, this._settings.get_uint('graph-width')),
            Math.max(10, this._settings.get_uint('graph-height')),
        ];
    }

    // Resolve the configured display order against the known metric ids.
    _orderedIds(allIds) {
        const raw = (this._settings.get_string('order') || '')
            .split(',').map(s => s.trim()).filter(Boolean);
        const out = [];
        for (const id of raw)
            if (allIds.includes(id) && !out.includes(id))
                out.push(id);
        for (const id of allIds)
            if (!out.includes(id))
                out.push(id);
        return out;
    }

    // Re-sequence the panel groups to match the configured order.
    _reorderGroups() {
        const order = this._orderedIds(Object.keys(this._groups));
        for (const id of order) {
            const g = this._groups[id];
            if (g)
                this._box.remove_child(g.group);
        }
        for (const id of order) {
            const g = this._groups[id];
            if (g)
                this._box.add_child(g.group);
        }
    }

    _makeGraphArea(Ctor) {
        const [gw, gh] = this._graphSize();
        const area = new Ctor({style_class: 'panelstats-graph'});
        area.set_style(`width:${gw}px;height:${gh}px;`);
        area.y_align = Clutter.ActorAlign.CENTER;
        area.x_align = Clutter.ActorAlign.CENTER;
        return area;
    }

    _buildUI() {
        this._box = new St.BoxLayout({
            style_class: 'panelstats-box',
            y_align: Clutter.ActorAlign.CENTER,
        });
        this.add_child(this._box);

        const defs = metricDefs(this._settings);
        const byId = Object.fromEntries(defs.map(d => [d.id, d]));
        for (const id of this._orderedIds(defs.map(d => d.id))) {
            const def = byId[id];
            const group = new St.BoxLayout({
                style_class: 'panelstats-group',
                y_align: Clutter.ActorAlign.CENTER,
            });
            const label = new St.Label({
                style_class: 'panelstats-mlabel',
                y_align: Clutter.ActorAlign.CENTER,
            });
            label.clutter_text.set_line_alignment(Pango.Alignment.CENTER);
            group.add_child(label);

            let area = null;
            if (def.kind === 'spark') {
                area = this._makeGraphArea(SparkArea);
                group.add_child(area);
            } else if (def.kind === 'bar') {
                area = this._makeGraphArea(BarArea);
                group.add_child(area);
            }

            this._box.add_child(group);
            this._groups[def.id] = {def, group, label, area, hist: []};
        }

        // Menu with live details.
        this._menuItems = {};
        for (const def of metricDefs(this._settings)) {
            const item = new PopupMenu.PopupMenuItem(`${def.displayName}: --`,
                {reactive: false});
            this.menu.addMenuItem(item);
            this._menuItems[def.id] = item;
        }
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        const t = i18n.getStrings(i18n.resolveLang(this._settings.get_string('language')));

        const resourcesItem = new PopupMenu.PopupMenuItem(t.menuResources);
        resourcesItem.connect('activate', () => this._openResources());
        this.menu.addMenuItem(resourcesItem);
        this._resourcesItem = resourcesItem;

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        const prefsItem = new PopupMenu.PopupMenuItem(t.menuPreferences);
        prefsItem.connect('activate', () => this._ext.openPreferences());
        this.menu.addMenuItem(prefsItem);
        this._prefsItem = prefsItem;

        const helpItem = new PopupMenu.PopupMenuItem(t.menuHelp);
        helpItem.connect('activate', () => this._openHelp());
        this.menu.addMenuItem(helpItem);
        this._helpItem = helpItem;

        const quitItem = new PopupMenu.PopupMenuItem(t.menuQuit);
        quitItem.connect('activate', () => this._quit());
        this.menu.addMenuItem(quitItem);
        this._quitItem = quitItem;
        this._applyMenuLanguage();
    }

    // Open the GNOME Resource Monitor (or System Monitor as a fallback).
    _openResources() {
        let cmd = null;
        if (GLib.find_program_in_path('resources'))
            cmd = 'resources';
        else if (GLib.find_program_in_path('gnome-system-monitor'))
            cmd = 'gnome-system-monitor';

        if (!cmd) {
            Main.notify?.('Panel Stats', 'No resource monitor found (install gnome-system-monitor).');
            return;
        }
        try {
            GLib.spawn_command_line_async(cmd);
        } catch (e) {
            logError(e, 'Panel Stats: failed to launch resource monitor');
        }
    }

    // Open the project page from metadata.url.
    _openHelp() {
        const url = this._ext.metadata?.url;
        if (!url)
            return;
        try {
            Gio.AppInfo.launch_default_for_uri(url, null);
        } catch (e) {
            logError(e, 'Panel Stats: failed to open help url');
        }
    }

    // Quit = disable this extension (removes it from the panel). Deferred so we
    // don't destroy the widget while the menu activation is still running.
    _quit() {
        const uuid = this._ext.uuid;
        const t = i18n.getStrings(
            i18n.resolveLang(this._settings.get_string('language')));
        // Tell the user how to bring it back before disabling.
        try {
            Main.notify?.(t.quitTitle, t.quitBody);
        } catch (e) { /* ignore */ }
        GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            Main.extensionManager.disableExtension(uuid);
            return GLib.SOURCE_REMOVE;
        });
    }

    _applySettings() {
        const s = this._settings;

        // Re-sequence first: removing/re-adding a child can reset its visibility,
        // so apply visibility AFTER reordering (otherwise hide/show toggles are
        // ignored).
        this._reorderGroups();

        // Visibility + colors + sizes for every group.
        for (const [id, g] of Object.entries(this._groups)) {
            g.group.visible = s.get_boolean(g.def.showKey);
            if (g.def.colorKey) {
                const rgba = parseColor(s.get_string(g.def.colorKey));
                if (g.area)
                    g.area.setColor(rgba);
            }
            if (g.area) {
                const [gw, gh] = this._graphSize();
                g.area.set_style(`width:${gw}px;height:${gh}px;`);
            }
            // refresh GPU display name in case gpu-label changed
            if (id === 'gpu')
                g.def.displayName =
                    (s.get_string('gpu-label') || 'GPU').replace(/\\n|\n/g, '');
        }

        // Trim history to the configured length.
        const len = Math.max(4, s.get_uint('graph-length'));
        for (const g of Object.values(this._groups)) {
            if (g.hist.length > len)
                g.hist = g.hist.slice(-len);
        }

        if (this._timeoutId)
            this._startTimer();

        this._applyMenuLanguage();
    }

    // Localize the action menu labels based on the language setting.
    _applyMenuLanguage() {
        const t = i18n.getStrings(
            i18n.resolveLang(this._settings.get_string('language')));
        if (this._resourcesItem)
            this._resourcesItem.label.text = t.menuResources;
        if (this._prefsItem)
            this._prefsItem.label.text = t.menuPreferences;
        if (this._helpItem)
            this._helpItem.label.text = t.menuHelp;
        if (this._quitItem)
            this._quitItem.label.text = t.menuQuit;
    }

    _startTimer() {
        if (this._timeoutId) {
            GLib.source_remove(this._timeoutId);
            this._timeoutId = 0;
        }
        const interval = Math.max(1, this._settings.get_uint('refresh-interval'));
        this._timeoutId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT, interval * 1000, () => {
                this._tick();
                return GLib.SOURCE_CONTINUE;
            });
    }

    _push(id, value) {
        const g = this._groups[id];
        if (!g)
            return;
        const len = Math.max(4, this._settings.get_uint('graph-length'));
        g.hist.push(value);
        while (g.hist.length > len)
            g.hist.shift();
        if (g.area)
            g.area.setHistory(g.hist.slice());
    }

    // Set "NAME value" label, name in the metric color, value in white.
    _setValueLabel(id, valueText) {
        const g = this._groups[id];
        if (!g)
            return;
        const color = this._settings.get_string(g.def.colorKey);
        const name = g.def.displayName;
        const style = this._labelStyle(id);

        let markup;
        if (style === 'vertical') {
            // Pure characters, stacked vertically, no number. Tighten font and
            // line spacing so 3-4 stacked letters fit within the panel height.
            g.label.set_style('font-size:7px;');
            try {
                g.label.clutter_text.set_line_spacing(-3072); // Pango units (~-3px)
            } catch (e) { /* ignore */ }
            const chars = Array.from(name).join('\n');
            markup = `<span foreground="${color}" weight="bold">${esc(chars)}</span>`;
        } else {
            g.label.set_style('font-size:9px;');
            try {
                g.label.clutter_text.set_line_spacing(0);
            } catch (e) { /* ignore */ }
            if (style === 'stacked') {
                // Name on top line, value on second line.
                markup = `<span foreground="${color}" weight="bold">${esc(name)}</span>\n` +
                         `<span foreground="#ffffff">${esc(valueText)}</span>`;
            } else {
                // Inline: name and value on one line.
                markup = `<span foreground="${color}" weight="bold">${esc(name)}</span>` +
                         ` <span foreground="#ffffff">${esc(valueText)}</span>`;
            }
        }
        g.label.clutter_text.set_markup(markup);
    }

    _labelStyle(id) {
        try {
            return this._settings.get_string(`label-style-${id}`);
        } catch (e) {
            return 'inline';
        }
    }

    _tick() {
        const s = this._settings;
        const interval = Math.max(1, s.get_uint('refresh-interval'));

        // CPU
        if (s.get_boolean('show-cpu')) {
            const cpu = this._cpu.percent();
            this._push('cpu', cpu);
            this._setValueLabel('cpu', `${cpu.toFixed(0)}%`);
            this._menuItems.cpu.label.text = `CPU: ${cpu.toFixed(0)}%`;
        }

        // RAM
        if (s.get_boolean('show-ram')) {
            const ram = this._mem.percent();
            const g = this._groups.ram;
            if (g.area)
                g.area.setValue(ram);
            this._setValueLabel('ram', `${ram.toFixed(0)}%`);
            this._menuItems.ram.label.text = `RAM: ${ram.toFixed(0)}%`;
        }

        // GPU + VRAM (both come from the async GPU poll)
        if (s.get_boolean('show-gpu') || s.get_boolean('show-vram')) {
            this._gpu.poll((util, memPct) => {
                if (s.get_boolean('show-gpu')) {
                    if (util == null) {
                        this._setValueLabel('gpu', '--');
                        this._menuItems.gpu.label.text = 'GPU: n/a';
                    } else {
                        this._push('gpu', util);
                        this._setValueLabel('gpu', `${util.toFixed(0)}%`);
                        this._menuItems.gpu.label.text =
                            `${this._groups.gpu.def.displayName}: ${util.toFixed(0)}%`;
                    }
                }
                if (s.get_boolean('show-vram')) {
                    const g = this._groups.vram;
                    if (memPct == null) {
                        this._setValueLabel('vram', '--');
                        this._menuItems.vram.label.text = 'VRAM: n/a';
                    } else {
                        if (g.area)
                            g.area.setValue(memPct);
                        this._setValueLabel('vram', `${memPct.toFixed(0)}%`);
                        this._menuItems.vram.label.text = `VRAM: ${memPct.toFixed(0)}%`;
                    }
                }
            });
        }

        // Network (download + upload rates) — rendered as a single-color pure
        // text readout (same style as the metric value characters).
        if (s.get_boolean('show-net')) {
            const rate = this._net.sample(interval);
            const down = `↓${bytesHuman(rate.down)}`;
            const up = `↑${bytesHuman(rate.up)}`;
            const g = this._groups.net;
            g.label.clutter_text.set_markup(
                `<span foreground="#ffffff" weight="bold">${esc(down)} ${esc(up)}</span>`);
            this._menuItems.net.label.text =
                `NET (${this._net.iface || '?'}): ${down}/s ${up}/s`;
        }
    }

    destroy() {
        if (this._timeoutId) {
            GLib.source_remove(this._timeoutId);
            this._timeoutId = 0;
        }
        if (this._settingsChangedId) {
            this._settings.disconnect(this._settingsChangedId);
            this._settingsChangedId = 0;
        }
        this._settings = null;
        super.destroy();
    }
});
