// Cairo drawing widgets for Panel Stats.
//
// SparkArea draws a mini line/spark graph of a 0..100 history; BarArea draws a
// vertical fill bar of a single 0..100 value. Both render a rounded dark box
// with a light border, matching the exelban/stats look.

import St from 'gi://St';
import GObject from 'gi://GObject';
import Cairo from 'gi://cairo';

// Unique GType suffix per hot-reload token: GType names must be unique within a
// process, so re-importing this module (hot reload) would otherwise fail with
// "Type name ... is already registered".
const _gtype = (globalThis.__PANELSTATS_TOKEN__ || String(Date.now()))
    .replace(/[^0-9A-Za-z]/g, '');

// parseColor converts "#rrggbb" to [r, g, b, alpha] in 0..1, or white on error.
export function parseColor(hex, alpha = 1.0) {
    let h = (hex || '').replace('#', '').trim();
    if (h.length === 3)
        h = h.split('').map(c => c + c).join('');
    if (h.length !== 6)
        return [1, 1, 1, alpha];
    const r = parseInt(h.slice(0, 2), 16) / 255;
    const g = parseInt(h.slice(2, 4), 16) / 255;
    const b = parseInt(h.slice(4, 6), 16) / 255;
    if ([r, g, b].some(isNaN))
        return [1, 1, 1, alpha];
    return [r, g, b, alpha];
}

function roundedRect(cr, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    cr.newSubPath();
    cr.arc(x + r, y + r, r, Math.PI, 1.5 * Math.PI);
    cr.arc(x + w - r, y + r, r, 1.5 * Math.PI, 2 * Math.PI);
    cr.arc(x + w - r, y + h - r, r, 0, 0.5 * Math.PI);
    cr.arc(x + r, y + h - r, r, 0.5 * Math.PI, Math.PI);
    cr.closePath();
}

function drawFrame(cr, w, h) {
    // dark background
    cr.setSourceRGBA(0, 0, 0, 0.42);
    roundedRect(cr, 0.5, 0.5, w - 1, h - 1, 4);
    cr.fill();
    // subtle light border
    cr.setSourceRGBA(1, 1, 1, 0.25);
    cr.setLineWidth(1);
    roundedRect(cr, 0.5, 0.5, w - 1, h - 1, 4);
    cr.stroke();
}

export const SparkArea = GObject.registerClass({GTypeName: `PanelStatsSparkArea${_gtype}`},
class SparkArea extends St.DrawingArea {
    _init(params = {}) {
        super._init(params);
        this._history = [];
        this._color = [0.24, 0.68, 0.91, 1];
        this.connect('repaint', () => this._draw());
    }

    setColor(color) {
        this._color = color;
        this.queue_repaint();
    }

    setHistory(hist) {
        this._history = hist;
        this.queue_repaint();
    }

    _draw() {
        const cr = this.get_context();
        try {
            const w = this.width;
            const h = this.height;
            if (!w || !h)
                return;
            const [r, g, b] = this._color;
            drawFrame(cr, w, h);

            const hist = this._history;
            if (hist.length >= 2) {
                cr.save();
                roundedRect(cr, 1, 1, w - 2, h - 2, 3);
                cr.clip();

                const n = hist.length;
                const stepX = (w - 4) / (n - 1);
                const yFor = v => (h - 2) - (Math.max(0, Math.min(100, v)) / 100) * (h - 4);
                const xFor = i => 2 + i * stepX;

                // filled area under the line
                cr.moveTo(xFor(0), h - 2);
                for (let i = 0; i < n; i++)
                    cr.lineTo(xFor(i), yFor(hist[i]));
                cr.lineTo(xFor(n - 1), h - 2);
                cr.closePath();
                cr.setSourceRGBA(r, g, b, 0.30);
                cr.fill();

                // the line itself
                cr.moveTo(xFor(0), yFor(hist[0]));
                for (let i = 1; i < n; i++)
                    cr.lineTo(xFor(i), yFor(hist[i]));
                cr.setSourceRGBA(r, g, b, 1.0);
                cr.setLineWidth(1.3);
                cr.stroke();

                cr.restore();
            }
        } finally {
            cr.$dispose();
        }
    }
});

export const BarArea = GObject.registerClass({GTypeName: `PanelStatsBarArea${_gtype}`},
class BarArea extends St.DrawingArea {
    _init(params = {}) {
        super._init(params);
        this._value = 0;
        this._color = [0.15, 0.79, 0.25, 1];
        this.connect('repaint', () => this._draw());
    }

    setValue(v) {
        this._value = v;
        this.queue_repaint();
    }

    setColor(color) {
        this._color = color;
        this.queue_repaint();
    }

    _draw() {
        const cr = this.get_context();
        try {
            const w = this.width;
            const h = this.height;
            if (!w || !h)
                return;
            drawFrame(cr, w, h);

            const [r, g, b] = this._color;
            const v = Math.max(0, Math.min(100, this._value)) / 100;
            const fh = (h - 2) * v;

            cr.save();
            roundedRect(cr, 1, 1, w - 2, h - 2, 3);
            cr.clip();
            cr.setSourceRGBA(r, g, b, 0.95);
            cr.rectangle(1, h - 1 - fh, w - 2, fh);
            cr.fill();
            cr.restore();
        } finally {
            cr.$dispose();
        }
    }
});
