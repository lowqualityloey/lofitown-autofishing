'use strict';
/**
 * A candidate or approved manifest has no asset yet: the validator requires its
 * asset and mirror fields to stay empty, so check-release-manifest.js must defer
 * the dist/ and mirror comparisons or every version-bump commit fails. Once the
 * manifest is tagged or published those same empty fields must fail loudly.
 *
 * Both halves run against a throwaway tree so the real manifest is never touched.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'check-release-manifest.js');
const DIST = path.join(ROOT, 'dist', 'autofish.user.js');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

/** A manifest with the fields the validator requires to be empty before tagging. */
function manifest(status) {
  return {
    version: PKG.version,
    status,
    asset_path: '',
    asset_size_bytes: 0,
    asset_sha256: '',
    mirror_url: '',
  };
}

function scratch(status) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manifest-defer-'));
  fs.mkdirSync(path.join(dir, 'scripts'));
  fs.mkdirSync(path.join(dir, 'dist'));
  fs.mkdirSync(path.join(dir, 'docs', 'releases'), { recursive: true });
  fs.copyFileSync(SCRIPT, path.join(dir, 'scripts', 'check-release-manifest.js'));
  fs.copyFileSync(DIST, path.join(dir, 'dist', 'autofish.user.js'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(PKG, null, 2));
  fs.writeFileSync(
    path.join(dir, 'docs', 'releases', PKG.version + '.json'),
    JSON.stringify(manifest(status), null, 2)
  );
  return dir;
}

function run(dir, ...args) {
  const res = spawnSync(
    process.execPath,
    [path.join(dir, 'scripts', 'check-release-manifest.js'), ...args],
    { cwd: dir, encoding: 'utf8' }
  );
  return { code: res.status, out: res.stdout, err: res.stderr };
}

test('a candidate manifest defers the asset and mirror checks', (t) => {
  const dir = scratch('candidate');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const plain = run(dir);
  assert.equal(plain.code, 0, plain.err);
  assert.match(plain.out, /status=candidate/);
  assert.match(plain.out, /asset=deferred until tagged/);
  assert.match(plain.out, /mirror=deferred/);

  const mirror = run(dir, '--mirror');
  assert.equal(mirror.code, 0, mirror.err);
  assert.match(mirror.out, /mirror=deferred/, 'a candidate never fetches the mirror');
});

test('an approved manifest defers the asset and mirror checks', (t) => {
  const dir = scratch('approved');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const res = run(dir);
  assert.equal(res.code, 0, res.err);
  assert.match(res.out, /status=approved/);
  assert.match(res.out, /asset=deferred until tagged/);
});

test('a published manifest with empty asset fields still fails', (t) => {
  const dir = scratch('published');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const res = run(dir);
  assert.equal(res.code, 1, 'published means the asset must be recorded: ' + res.out);
  assert.match(res.err, /MANIFEST_DRIFT\|asset_path/);
  assert.match(res.err, /MANIFEST_DRIFT\|asset_size_bytes/);
  assert.match(res.err, /MANIFEST_DRIFT\|asset_sha256/);
  assert.match(res.err, /fix=rebuild with node build-userscript\.js/);
});
