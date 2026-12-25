// Panel Stats — preferences entry point (thin, STABLE loader).
//
// The prefs dialog imports this file by its fixed URL once per dialog open, and
// GJS caches that module. To allow editing the real prefs code and seeing the
// change without restarting, we re-export the implementation from prefsimpl.js
// with a per-open cache-busting token.
//
// => Do not put logic here. Edit prefsimpl.js instead.

const token = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const impl = await import(`./prefsimpl.js?t=${token}`);

export default impl.default;
