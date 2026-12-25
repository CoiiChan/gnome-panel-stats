// Panel Stats — preferences (real implementation, cache-busted by prefs.js).
//
// Version-independent: does not import the shell's ExtensionPreferences base;
// loads GSettings directly from the extension's schemas dir. UI text is
// localized via lib/i18n.js based on the `language` setting (System/中文/English).

import Adw from 'gi://Adw?version=1';
import Gtk from 'gi://Gtk?version=4.0';
import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const SCHEMA_ID = 'org.gnome.shell.extensions.panelstats';

const _tok = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const i18n = await import(`./lib/i18n.js?t=${_tok}`);

function hexToRgba(hex) {
    const rgba = new Gdk.RGBA();
    if (!rgba.parse(hex || '#ffffff'))
        rgba.parse('#ffffff');
    return rgba;
}

function rgbaToHex(rgba) {
    const c = v => Math.round(Math.max(0, Math.min(1, v)) * 255)
        .toString(16).padStart(2, '0');
    return `#${c(rgba.red)}${c(rgba.green)}${c(rgba.blue)}`;
}

// Resolve the order string against the known metric ids.
function orderedIds(rawStr, allIds) {
    const raw = (rawStr || '').split(',').map(s => s.trim()).filter(Boolean);
    const out = [];
    for (const id of raw)
        if (allIds.includes(id) && !out.includes(id))
            out.push(id);
    for (const id of allIds)
        if (!out.includes(id))
            out.push(id);
    return out;
}

export default class PanelStatsPreferences {
    constructor(metadata) {
        this._metadata = metadata;
        this._settings = null;
    }

    _getSettings() {
        if (this._settings)
            return this._settings;

        const dir = this._metadata.dir; // Gio.File of the extension directory
        let schema = null;
        try {
            const schemaDir = dir.get_child('schemas').get_path();
            const source = Gio.SettingsSchemaSource.new_from_directory(
                schemaDir, Gio.SettingsSchemaSource.get_default(), false);
            schema = source.lookup(SCHEMA_ID, true);
        } catch (e) {
            // fall through
        }
        if (!schema) {
            const source = Gio.SettingsSchemaSource.get_default();
            schema = source.lookup(SCHEMA_ID, true);
        }
        this._settings = new Gio.Settings({settings_schema: schema});
        return this._settings;
    }

    async fillPreferencesWindow(window) {
        const settings = this._getSettings();
        const lang = i18n.resolveLang(settings.get_string('language'));
        const t = i18n.getStrings(lang);

        window.search_enabled = true;

        const genPage = new Adw.PreferencesPage({
            title: t.general,
            icon_name: 'preferences-system-symbolic',
        });

        // Display (with order controls)
        const METRICS = [
            {id: 'cpu', key: 'show-cpu', title: t.showCpu, desc: t.showCpuDesc},
            {id: 'gpu', key: 'show-gpu', title: t.showGpu, desc: t.showGpuDesc},
            {id: 'vram', key: 'show-vram', title: t.showVram, desc: t.showVramDesc},
            {id: 'ram', key: 'show-ram', title: t.showRam, desc: t.showRamDesc},
            {id: 'net', key: 'show-net', title: t.showNet, desc: t.showNetDesc},
        ];
        const allIds = METRICS.map(m => m.id);
        const byId = Object.fromEntries(METRICS.map(m => [m.id, m]));

        const gen = new Adw.PreferencesGroup({title: t.display});
        genPage.add(gen);

        const rows = [];
        const rebuild = () => {
            for (const r of rows)
                gen.remove(r);
            rows.length = 0;

            const ids = orderedIds(settings.get_string('order'), allIds);
            ids.forEach((id, idx) => {
                const m = byId[id];
                const row = new Adw.SwitchRow({title: m.title, subtitle: m.desc});
                row.active = settings.get_boolean(m.key);
                row.connect('notify::active', () => {
                    settings.set_boolean(m.key, row.active);
                });

                const up = new Gtk.Button({
                    icon_name: 'go-up-symbolic', valign: Gtk.Align.CENTER,
                    has_frame: false, tooltip_text: t.moveUp,
                });
                up.sensitive = idx > 0;
                up.connect('clicked', () => move(id, -1));

                const down = new Gtk.Button({
                    icon_name: 'go-down-symbolic', valign: Gtk.Align.CENTER,
                    has_frame: false, tooltip_text: t.moveDown,
                });
                down.sensitive = idx < ids.length - 1;
                down.connect('clicked', () => move(id, 1));

                row.add_suffix(up);
                row.add_suffix(down);

                gen.add(row);
                rows.push(row);
            });
        };

        const move = (id, dir) => {
            const ids = orderedIds(settings.get_string('order'), allIds);
            const i = ids.indexOf(id);
            const j = i + dir;
            if (i < 0 || j < 0 || j >= ids.length)
                return;
            [ids[i], ids[j]] = [ids[j], ids[i]];
            settings.set_string('order', ids.join(','));
            rebuild();
        };

        rebuild();

        // Behavior
        const behavior = new Adw.PreferencesGroup({title: t.behavior});
        genPage.add(behavior);
        behavior.add(this._spinRow(settings, 'refresh-interval', t.refreshInterval, 1, 60));
        behavior.add(this._spinRow(settings, 'graph-length', t.graphHistory, 8, 200));
        behavior.add(this._spinRow(settings, 'graph-width', t.graphWidth, 16, 200));
        behavior.add(this._spinRow(settings, 'graph-height', t.graphHeight, 10, 64));

        const entry = new Adw.EntryRow({title: t.gpuLabel});
        entry.text = settings.get_string('gpu-label');
        entry.connect('changed', () => {
            settings.set_string('gpu-label', entry.text || 'GPU');
        });
        behavior.add(entry);

        // Language
        const langGroup = new Adw.PreferencesGroup({title: t.language});
        genPage.add(langGroup);
        const langRow = new Adw.ComboRow({title: t.languageLabel});
        langRow.model = Gtk.StringList.new([t.langSystem, t.langZh, t.langEn]);
        const cur = settings.get_string('language');
        langRow.selected = cur === 'zh' ? 1 : cur === 'en' ? 2 : 0;
        langRow.connect('notify::selected', () => {
            const map = ['system', 'zh', 'en'];
            settings.set_string('language', map[langRow.selected] ?? 'system');
        });
        langGroup.add(langRow);

        window.add(genPage);

        // Components (label style + colors per metric)
        const compPage = new Adw.PreferencesPage({
            title: t.components,
            icon_name: 'applications-system-symbolic',
        });

        const styleGroup = new Adw.PreferencesGroup({title: t.labelStyle});
        compPage.add(styleGroup);
        const styles = ['inline', 'vertical', 'stacked'];
        const styleLabels = [t.styleInline, t.styleVertical, t.styleStacked];
        for (const [id, label] of [['cpu', 'CPU'], ['ram', 'RAM'], ['gpu', 'GPU'], ['vram', 'VRAM'], ['disk', t.diskShort]]) {
            const row = new Adw.ComboRow({title: label});
            row.model = Gtk.StringList.new(styleLabels);
            const cur = settings.get_string(`label-style-${id}`);
            const idx = styles.indexOf(cur);
            row.selected = idx >= 0 ? idx : 0;
            row.connect('notify::selected', () => {
                settings.set_string(`label-style-${id}`, styles[row.selected] ?? 'inline');
            });
            styleGroup.add(row);
        }

        const colorGroup = new Adw.PreferencesGroup({title: t.graphColors});
        compPage.add(colorGroup);
        colorGroup.add(this._colorRow(settings, 'cpu-color', t.cpuColor));
        colorGroup.add(this._colorRow(settings, 'ram-color', t.ramColor));
        colorGroup.add(this._colorRow(settings, 'gpu-color', t.gpuColor));
        colorGroup.add(this._colorRow(settings, 'vram-color', t.vramColor));
        colorGroup.add(this._colorRow(settings, 'disk-color', t.diskColor));

        // Disks (add/remove free-space monitors for paths)
        const diskGroup = new Adw.PreferencesGroup({title: t.disks});
        compPage.add(diskGroup);
        const diskRows = [];
        const rebuildDisks = () => {
            for (const r of diskRows)
                diskGroup.remove(r);
            diskRows.length = 0;

            const namesGet = () => {
                try { return settings.get_value('disk-names').deepUnpack(); }
                catch (e) { return {}; }
            };
            const namesSet = o => settings.set_value('disk-names',
                new GLib.Variant('a{ss}', o));

            const paths = settings.get_strv('disk-paths');
            for (const p of paths) {
                // Row: path as title, editable display name as the value.
                const row = new Adw.EntryRow({title: p});
                row.text = (namesGet()[p] || '');
                row.set_tooltip_text(p);
                row.connect('changed', () => {
                    const o = namesGet();
                    const v = (row.text || '').trim();
                    if (v) o[p] = v; else delete o[p];
                    namesSet(o);
                });
                const rm = new Gtk.Button({
                    icon_name: 'list-remove-symbolic', valign: Gtk.Align.CENTER,
                    has_frame: false, tooltip_text: t.removeDisk,
                });
                rm.connect('clicked', () => {
                    settings.set_strv('disk-paths',
                        settings.get_strv('disk-paths').filter(x => x !== p));
                    const o = namesGet();
                    if (p in o) { delete o[p]; namesSet(o); }
                    rebuildDisks();
                });
                row.add_suffix(rm);
                diskGroup.add(row);
                diskRows.push(row);
            }

            const addRow = new Adw.EntryRow({title: t.addDisk});
            const doAdd = p => {
                p = (p || '').trim();
                if (!p)
                    return;
                const cur = settings.get_strv('disk-paths');
                if (!cur.includes(p)) {
                    cur.push(p);
                    settings.set_strv('disk-paths', cur);
                }
                rebuildDisks();
            };
            const addBtn = new Gtk.Button({
                icon_name: 'list-add-symbolic', valign: Gtk.Align.CENTER,
                has_frame: false, tooltip_text: t.addDisk,
            });
            addBtn.connect('clicked', () => doAdd(addRow.text));
            addRow.connect('entry-activated', () => doAdd(addRow.text));
            const browseBtn = new Gtk.Button({
                icon_name: 'folder-open-symbolic', valign: Gtk.Align.CENTER,
                has_frame: false, tooltip_text: t.browse,
            });
            browseBtn.connect('clicked', () => {
                try {
                    const dlg = new Gtk.FileDialog({title: t.addDisk});
                    dlg.select_folder(window, null, (dl, res) => {
                        try {
                            const f = dl.select_folder_finish(res);
                            if (f)
                                doAdd(f.get_path());
                        } catch (e) { /* cancelled */ }
                    });
                } catch (e) { /* ignore */ }
            });
            addRow.add_suffix(browseBtn);
            addRow.add_suffix(addBtn);
            diskGroup.add(addRow);
            diskRows.push(addRow);
        };
        rebuildDisks();

        window.add(compPage);
    }

    _switchRow(settings, key, title, subtitle) {
        const row = new Adw.SwitchRow({title, subtitle});
        settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
        return row;
    }

    _spinRow(settings, key, title, lower, upper) {
        const adjustment = new Gtk.Adjustment({
            lower, upper, step_increment: 1, page_increment: 5, value: 0,
        });
        const row = new Adw.SpinRow({title, adjustment});
        row.value = settings.get_uint(key);
        row.connect('notify::value', () => {
            settings.set_uint(key, Math.round(row.value));
        });
        return row;
    }

    _colorRow(settings, key, title) {
        const row = new Adw.ActionRow({title});
        // Use Gtk.ColorButton (signal `color-set` fires only on a real user
        // choice). Gtk.ColorDialogButton emits notify::rgba on realize with the
        // dialog's default color, which could clobber the stored value.
        const button = new Gtk.ColorButton({
            use_alpha: false,
            valign: Gtk.Align.CENTER,
        });
        button.set_rgba(hexToRgba(settings.get_string(key)));
        button.connect('color-set', () => {
            settings.set_string(key, rgbaToHex(button.get_rgba()));
        });
        row.add_suffix(button);
        row.activatable_widget = button;
        return row;
    }
}
