/* 1337ramp preview cache housekeeping (no DOM). The panel writes proxy frames to <tmp>/1337ramp/<hash>/;
   prune() removes cache folders not used for maxDays, touch() marks a folder as used when it is reused.
   fs/path are passed in so the same code runs in the CEP panel and in node tests. */
(function (root) {
  'use strict';
  function touch(fs, dir, now) { try { var t = new Date(now || Date.now()); fs.utimesSync(dir, t, t); } catch (e) {} }
  // fs.rmSync only exists from Node 14.14; CEP 9 ships Node 8, so walk the tree by hand there.
  // lstat, not stat: a symlink is unlinked, never followed out of the cache folder.
  function rmTree(fs, path, p) {
    if (typeof fs.rmSync === 'function') return fs.rmSync(p, { recursive: true, force: true });
    var st;
    try { st = fs.lstatSync(p); } catch (e) { return; }      // already gone = force
    if (!st.isDirectory()) return fs.unlinkSync(p);
    fs.readdirSync(p).forEach(function (n) { rmTree(fs, path, path.join(p, n)); });
    fs.rmdirSync(p);
  }
  // mkdirSync's { recursive } option is from Node 10.12; Node 8 ignores it and throws ENOENT
  // when the parent (<tmp>/1337ramp on a first run) is missing. Create parents one by one.
  function mkdirp(fs, path, p) {
    try { if (fs.statSync(p).isDirectory()) return; } catch (e) {}
    var parent = path.dirname(p);
    if (parent !== p) mkdirp(fs, path, parent);
    try { fs.mkdirSync(p); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  function prune(fs, path, base, maxDays, now) {
    var removed = 0, cutoff = (now || Date.now()) - maxDays * 864e5, names = [];
    try { names = fs.readdirSync(base); } catch (e) { return 0; }
    names.forEach(function (n) {
      if (!/^[0-9a-f]{12}$/.test(n)) return;                 // only our own hash folders
      var d = path.join(base, n), st;
      try { st = fs.statSync(d); } catch (e) { return; }
      if (!st.isDirectory() || st.mtime.getTime() >= cutoff) return;
      // drop the .done marker first: if a locked frame stops the delete halfway, the folder is rebuilt, never loaded half empty
      try { fs.unlinkSync(path.join(d, '.done')); } catch (e) {}
      try { rmTree(fs, path, d); removed++; } catch (e) {}
    });
    return removed;
  }
  var API = { prune: prune, touch: touch, rmTree: rmTree, mkdirp: mkdirp };
  if (typeof window !== 'undefined') window.RAMPCACHE = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(this);
