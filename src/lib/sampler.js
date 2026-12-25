// System sampling helpers for the Panel Stats extension.
//
// The acquisition logic mirrors the custom indicator-sysmonitor sensors:
//   {cpu}           average CPU usage (from /proc/stat deltas)
//   {mem}           RAM usage = 100 - 100*MemAvailable/MemTotal (/proc/meminfo)
//   {nvgpu}         NVIDIA GPU utilization (nvidia-smi utilization.gpu)
//   {nvgpumem}      NVIDIA GPU memory usage (nvidia-smi memory.used/memory.total)
//   {simpleNet_up}  upload bytes/sec on the default interface (formatted B/K/M/G)
//   {simpleNet_down} download bytes/sec on the default interface
//
// CPU/RAM/net are read straight from /proc (cheap, synchronous). GPU is queried
// from nvidia-smi asynchronously (AMD sysfs fallback) so the shell never blocks.

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

const decoder = new TextDecoder('utf-8');

function readText(path) {
    try {
        const [ok, bytes] = GLib.file_get_contents(path);
        if (!ok || !bytes)
            return null;
        return decoder.decode(bytes);
    } catch (e) {
        return null;
    }
}

function clampPct(v) {
    if (!isFinite(v))
        return 0;
    return Math.max(0, Math.min(100, v));
}

// bytesHuman formats a bytes/sec value the same way the indicator-sysmonitor
// simpleNet sensors do: integer + B/K/M/G with base 1000.
export function bytesHuman(n) {
    if (!isFinite(n) || n < 0)
        n = 0;
    if (n < 1000)
        return `${Math.round(n)}B`;
    if (n < 1e6)
        return `${Math.round(n / 1e3)}K`;
    if (n < 1e9)
        return `${Math.round(n / 1e6)}M`;
    return `${Math.round(n / 1e9)}G`;
}

// ---- CPU -----------------------------------------------------------------
export class CpuSampler {
    constructor() {
        this._last = this._read();
    }

    _read() {
        const txt = readText('/proc/stat');
        if (!txt)
            return null;
        const line = txt.split('\n', 1)[0];
        // cpu user nice system idle iowait irq softirq steal guest guest_nice
        const parts = line.trim().split(/\s+/).slice(1).map(Number);
        const idle = (parts[3] || 0) + (parts[4] || 0);
        let total = 0;
        for (const p of parts)
            total += p;
        return {idle, total};
    }

    percent() {
        const now = this._read();
        if (!now || !this._last) {
            this._last = now;
            return 0;
        }
        const dt = now.total - this._last.total;
        const di = now.idle - this._last.idle;
        this._last = now;
        if (dt <= 0)
            return 0;
        return clampPct(((dt - di) / dt) * 100);
    }
}

// ---- Memory --------------------------------------------------------------
export class MemSampler {
    percent() {
        const txt = readText('/proc/meminfo');
        if (!txt)
            return 0;
        let total = 0;
        let avail = 0;
        for (const line of txt.split('\n')) {
            const m = line.match(/^(\w+):\s+(\d+)/);
            if (!m)
                continue;
            if (m[1] === 'MemTotal')
                total = Number(m[2]);
            else if (m[1] === 'MemAvailable')
                avail = Number(m[2]);
        }
        if (!total)
            return 0;
        return clampPct(((total - avail) / total) * 100);
    }
}

// ---- Network -------------------------------------------------------------
// NetSampler returns download/upload rates (bytes/sec) for the default route
// interface, analogous to indicator-sysmonitor's simpleNet_up / simpleNet_down.
export class NetSampler {
    constructor() {
        this._iface = null;
        this._last = null;
        this._lastTime = 0;
    }

    get iface() {
        return this._iface;
    }

    _defaultIface() {
        // /proc/net/route: field 0 = Iface, field 1 = Destination (hex).
        const txt = readText('/proc/net/route');
        if (txt) {
            for (const line of txt.split('\n').slice(1)) {
                const f = line.trim().split(/\s+/);
                if (f.length >= 2 && f[1] === '00000000')
                    return f[0];
            }
        }
        return null;
    }

    _read() {
        if (!this._iface)
            this._iface = this._defaultIface();
        if (!this._iface)
            return null;
        const txt = readText('/proc/net/dev');
        if (!txt)
            return null;
        for (const line of txt.split('\n')) {
            const idx = line.indexOf(':');
            if (idx < 0)
                continue;
            if (line.slice(0, idx).trim() !== this._iface)
                continue;
            const parts = line.slice(idx + 1).trim().split(/\s+/).map(Number);
            // rx bytes = field 0, tx bytes = field 8
            return {rx: parts[0] || 0, tx: parts[8] || 0};
        }
        return null;
    }

    sample(intervalSec) {
        const cur = this._read();
        const now = Date.now();
        if (!cur)
            return {down: 0, up: 0};
        if (!this._last) {
            this._last = cur;
            this._lastTime = now;
            return {down: 0, up: 0};
        }
        let dt = (now - this._lastTime) / 1000;
        if (dt <= 0)
            dt = intervalSec > 0 ? intervalSec : 1;
        const dRx = Math.max(0, cur.rx - this._last.rx);
        const dTx = Math.max(0, cur.tx - this._last.tx);
        this._last = cur;
        this._lastTime = now;
        return {down: dRx / dt, up: dTx / dt};
    }
}

// ---- GPU -----------------------------------------------------------------
// GpuSampler discovers and polls GPU utilization + memory usage.
//   util   -> nvgpu  (%)  : nvidia-smi utilization.gpu  or AMD gpu_busy_percent
//   memPct -> nvgpumem (%) : nvidia-smi memory.used/memory.total
export class GpuSampler {
    constructor() {
        this._busyPaths = [];
        for (let i = 0; i < 16; i++) {
            const p = `/sys/class/drm/card${i}/device/gpu_busy_percent`;
            if (GLib.file_test(p, GLib.FileTest.EXISTS))
                this._busyPaths.push(p);
        }
        try {
            this._nvidia = GLib.find_program_in_path('nvidia-smi') || null;
        } catch (e) {
            this._nvidia = null;
        }
        this._util = null;
        this._memPct = null;
        this._lastPoll = 0;
        this._pending = false;
    }

    get available() {
        return this._busyPaths.length > 0 || !!this._nvidia;
    }

    // poll(callback) calls callback(util, memPct) with the latest known values
    // (null where unavailable).
    poll(callback) {
        // AMD: utilization only.
        if (this._busyPaths.length > 0) {
            const t = readText(this._busyPaths[0]);
            if (t != null) {
                const v = parseFloat(t.trim());
                if (!isNaN(v))
                    this._util = clampPct(v);
                callback?.(this._util, this._memPct);
                return;
            }
        }

        if (this._nvidia) {
            const now = Date.now();
            if (this._pending || now - this._lastPoll < 1200) {
                callback?.(this._util, this._memPct);
                return;
            }
            this._lastPoll = now;
            this._pending = true;
            try {
                const proc = Gio.Subprocess.new(
                    [this._nvidia, '--query-gpu=utilization.gpu,memory.used,memory.total',
                        '--format=csv,noheader,nounits'],
                    Gio.SubprocessFlags.STDOUT_PIPE |
                    Gio.SubprocessFlags.STDERR_SILENCE);
                proc.communicate_utf8_async(null, null, (p, res) => {
                    this._pending = false;
                    try {
                        const [, out] = p.communicate_utf8_finish(res);
                        const line = (out || '').split('\n')[0].trim();
                        const parts = line.split(',').map(s => parseFloat(s.trim()));
                        if (parts.length >= 3 && !isNaN(parts[0]))
                            this._util = clampPct(parts[0]);
                        if (parts.length >= 3 && parts[2] > 0)
                            this._memPct = clampPct((parts[1] / parts[2]) * 100);
                    } catch (e) {
                        // keep last values
                    }
                    callback?.(this._util, this._memPct);
                });
            } catch (e) {
                this._pending = false;
                callback?.(this._util, this._memPct);
            }
            return;
        }

        callback?.(null, null);
    }
}

// ---- Disk used space -----------------------------------------------------
// DiskSampler queries filesystem::free / filesystem::size for a path and
// reports USED space percentage (0-100).
// The query is ASYNCHRONOUS with a hard timeout (cancel), so a dead Samba mount
// or a hot-plugged/missing path can never block the shell. On any error /
// missing path the callback receives null (treated as "unavailable").
export class DiskSampler {
    // query(path, callback) -> callback({pct, free, size} | null)
    query(path, callback) {
        let file;
        try {
            file = Gio.File.new_for_path(path);
        } catch (e) {
            callback(null);
            return;
        }

        const cancellable = new Gio.Cancellable();
        let done = false;
        let timerId = 0;
        timerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 2500, () => {
            timerId = 0;
            try {
                cancellable.cancel();
            } catch (e) { /* ignore */ }
            return GLib.SOURCE_REMOVE;
        });

        const finish = (result) => {
            if (done)
                return;
            done = true;
            if (timerId) {
                GLib.source_remove(timerId);
                timerId = 0;
            }
            callback(result);
        };

        try {
            file.query_filesystem_info_async(
                'filesystem::free,filesystem::size',
                GLib.PRIORITY_DEFAULT, cancellable,
                (src, res) => {
                    try {
                        const info = src.query_filesystem_info_finish(res);
                        const free = info.get_attribute_uint64('filesystem::free');
                        const size = info.get_attribute_uint64('filesystem::size');
                        if (size > 0) {
                            const used = size > free ? size - free : 0;
                            finish({pct: (used / size) * 100, used, free, size});
                        }
                        else
                            finish(null);
                    } catch (e) {
                        finish(null);
                    }
                });
        } catch (e) {
            finish(null);
        }
    }
}

// bytesToHuman formats a byte count as e.g. "12G", "512M".
export function bytesToHuman(n) {
    if (!isFinite(n) || n <= 0)
        return '0B';
    const u = ['B', 'K', 'M', 'G', 'T', 'P'];
    let i = 0;
    while (n >= 1000 && i < u.length - 1) {
        n /= 1000;
        i++;
    }
    return `${n >= 100 ? Math.round(n) : n.toFixed(1)}${u[i]}`;
}
