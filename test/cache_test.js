// node test/cache_test.js : prune() removes only stale 1337ramp hash folders
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const C = require(path.join(__dirname, '..', 'cep', 'cache.js'));
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ramp-cache-test-'));
const mk = (name, daysOld) => { const d = path.join(base, name); fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'f_00001.jpg'), 'x');
  const t = new Date(Date.now() - daysOld * 864e5); fs.utimesSync(d, t, t); return d; };
const oldHash = mk('aaaaaaaaaaaa', 30), freshHash = mk('bbbbbbbbbbbb', 2), notOurs = mk('keep-me', 90);
const reused = mk('cccccccccccc', 30); C.touch(fs, reused);
const n = C.prune(fs, path, base, 14);
assert.strictEqual(n, 1, 'exactly one stale folder removed');
assert.ok(!fs.existsSync(oldHash), 'stale hash folder removed');
assert.ok(fs.existsSync(freshHash), 'recent folder kept');
assert.ok(fs.existsSync(notOurs), 'folders that are not ours are never touched');
assert.ok(fs.existsSync(reused), 'touch() keeps a reused folder alive');
assert.strictEqual(C.prune(fs, path, path.join(base, 'missing'), 14), 0, 'missing cache dir is fine');

// Node 8 path (CEP 9): same prune with an fs that has no rmSync. Nested folders go,
// a symlink inside a stale folder is unlinked and its target outside the cache survives.
const node8fs = Object.assign({}, fs); delete node8fs.rmSync;
const outside = path.join(base, 'keep-me', 'target.txt'); fs.writeFileSync(outside, 'y');
const deep = mk('dddddddddddd', 30); fs.mkdirSync(path.join(deep, 'sub', 'subsub'), { recursive: true });
fs.writeFileSync(path.join(deep, 'sub', 'subsub', 'f.jpg'), 'x'); fs.symlinkSync(outside, path.join(deep, 'sub', 'link'));
const t = new Date(Date.now() - 30 * 864e5); fs.utimesSync(deep, t, t);
assert.strictEqual(C.prune(node8fs, path, base, 14), 1, 'node 8 fallback removes the stale nested folder');
assert.ok(!fs.existsSync(deep), 'nested stale folder fully removed without rmSync');
assert.ok(fs.existsSync(outside), 'symlink target outside the folder is not followed');
assert.ok(fs.existsSync(freshHash) && fs.existsSync(reused), 'fresh folders still kept on the fallback path');
// Node 8 mkdirSync ignores { recursive } and throws ENOENT on a missing parent.
node8fs.mkdirSync = (p) => fs.mkdirSync(p);
const nested = path.join(base, 'fresh-tmp', '1337ramp', 'eeeeeeeeeeee');
assert.throws(() => node8fs.mkdirSync(nested, { recursive: true }), /ENOENT/, 'the Node 8 stand-in really ignores recursive');
C.mkdirp(node8fs, path, nested); C.mkdirp(node8fs, path, nested);  // second call is a no-op
assert.ok(fs.statSync(nested).isDirectory(), 'mkdirp creates missing parents without { recursive }');
// a delete that fails halfway (a frame locked on Windows) must not leave the .done marker behind
const locked = mk('ffffffffffff', 30); fs.writeFileSync(path.join(locked, '.done'), ''); fs.writeFileSync(path.join(locked, 'f_00001.jpg'), 'x');
fs.utimesSync(locked, t, t);
const lockfs = Object.assign({}, node8fs, { unlinkSync: (p) => { if (/f_00001\.jpg$/.test(p)) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); return fs.unlinkSync(p); },
  readdirSync: (p) => fs.readdirSync(p).reverse() });   // .done listed last, so the order alone can't save it
assert.strictEqual(C.prune(lockfs, path, base, 14), 0, 'a failed delete is not counted');
assert.ok(fs.existsSync(locked) && !fs.existsSync(path.join(locked, '.done')), 'half-deleted folder keeps no .done marker');
C.rmTree(node8fs, path, path.join(base, 'never-existed'));   // force semantics: no throw
C.rmTree(node8fs, path, base);
assert.ok(!fs.existsSync(base), 'rmTree fallback removes the whole test dir');
console.log('cache_test: 15 checks passed');
