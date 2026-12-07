#!/usr/bin/env node
// @ts-check
/**
 * Fail when the release manifest falls behind what actually ships.
 *
 * validate-release-manifest.sh owns the manifest schema, the lifecycle order, the tag-equals-v+version
 * rule and every RELEASE-STATUS owner block. It cannot see the version package.json ships or the bytes
 * under dist/, which is what gets uploaded. This compares the manifest with those two things.
 *
 * Lifecycle: a candidate or approved manifest has no asset yet — the validator requires its asset and
 * mirror fields to stay empty — so those comparisons are deferred until tagging and only the version
 * must already agree. A tagged or published manifest is checked in full, and with --mirror the
 * published mirror bytes are compared too.
 *
 * Every failure prints `fix=` naming the action that clears it. Exit 0 consistent, 1 drift, 2 input.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('crypto');

const withMirror = process.argv.slice(2).includes('--mirror');

const ROOT = path.resolve(__dirname, '..');
const RELEASES = path.join(ROOT, 'docs', 'releases');
const DIST_REL = 'dist/autofish.user.js';
const DIST = path.join(ROOT, 'dist', 'autofish.user.js');

const FIX = {
  manifest_count: 'keep one docs/releases/*.json and move older manifests out of docs/releases (the glob is not recursive)',
  manifest_json: 'fix the JSON syntax in the manifest',
  package_json: 'fix the JSON syntax in package.json',
  version: 'bump package.json and the manifest to the same version in one change',
  asset_path: 'set asset_path to ' + DIST_REL,
  dist_missing: 'build it with node build-userscript.js',
  asset_size_bytes: 'rebuild with node build-userscript.js, then record the new size in the manifest',
  asset_sha256: 'rebuild with node build-userscript.js, then record the new sha256 in the manifest',
  mirror_url: 'point mirror_url at the published v<version> mirror asset (https://github.com/lowqualityloey/lofitown-autofishing-dist/releases/download/v<version>/autofish.user.js)',
  mirror_asset_size_bytes: 'publish the mirror with node scripts/release.js so it serves the manifest bytes',
  mirror_asset_sha256: 'publish the mirror with node scripts/release.js so it serves the manifest bytes',
};

/** @type {{field: string, expected: string, found: string}[]} */
const drift = [];

/**
 * @param {string} field
 * @param {unknown} expected
 * @param {unknown} found
 */
function check(field, expected, found) {
  if (expected !== found) {
    drift.push({ field, expected: String(expected), found: String(found) });
  }
}

/** Structural problems are input errors (2); drift between valid inputs is 1.
 * @param {string} field
 * @param {string} expected
 * @param {string} found
 */
function stop(field, expected, found) {
  drift.push({ field, expected, found });
  summarize(2);
}

/** @param {string} file @returns {any} */
function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    stop(
      file.endsWith('package.json') ? 'package_json' : 'manifest_json',
      'valid JSON',
      String(err && err.message)
    );
  }
}

const manifests = fs.existsSync(RELEASES)
  ? fs.readdirSync(RELEASES).filter((name) => name.endsWith('.json')).sort()
  : [];
const manifestRel =
  manifests.length === 1 ? path.join('docs', 'releases', manifests[0]) : '(unresolved)';
if (manifests.length !== 1) {
  stop('manifest_count', '1 file in docs/releases', String(manifests.length) + ' (' + manifests.join(', ') + ')');
}

const manifest = readJson(path.join(RELEASES, manifests[0]));
const pkg = readJson(path.join(ROOT, 'package.json'));

const status = String(manifest.status || '');
/** The validator keeps asset and mirror facts empty until tagging. */
const deferred = status === 'candidate' || status === 'approved';

check('version', pkg.version, manifest.version);

/** @type {any} */
let bytes = null;
let digest = '';
if (!deferred) {
  if (!fs.existsSync(DIST)) stop('dist_missing', DIST_REL, 'missing');
  bytes = fs.readFileSync(DIST);
  digest = crypto.createHash('sha256').update(bytes).digest('hex');
  check('asset_path', DIST_REL, manifest.asset_path);
  check('asset_size_bytes', bytes.length, manifest.asset_size_bytes);
  check('asset_sha256', digest, manifest.asset_sha256);
}

/** Download the mirror asset and compare it with the manifest. */
async function verifyMirror() {
  const url = manifest.mirror_url;
  if (typeof url !== 'string' || !url.startsWith('https://')) {
    drift.push({ field: 'mirror_url', expected: 'an https asset URL', found: String(url) });
    return;
  }
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) {
    drift.push({ field: 'mirror_url', expected: 'HTTP 200', found: String(res.status) });
    return;
  }
  const mirrorBytes = Buffer.from(await res.arrayBuffer());
  check('mirror_asset_size_bytes', manifest.asset_size_bytes, mirrorBytes.length);
  check(
    'mirror_asset_sha256',
    manifest.asset_sha256,
    crypto.createHash('sha256').update(mirrorBytes).digest('hex')
  );
}

/** @param {number} [exitCode] */
function summarize(exitCode = 1) {
  if (drift.length) {
    for (const item of drift) {
      console.error(
        `MANIFEST_DRIFT|${item.field}|expected=${item.expected}|found=${item.found}|fix=${FIX[item.field] || 'see docs/releases/CHECKLIST.md'}`
      );
    }
    console.error(`FAILED|MANIFEST=${manifestRel}|ERRORS=${drift.length}`);
    process.exit(exitCode);
  }
  if (deferred) {
    console.log(
      `MANIFEST_CONSISTENT|MANIFEST=${manifestRel}|version=${manifest.version}` +
        `|status=${status}|asset=deferred until tagged|mirror=deferred`
    );
    return;
  }
  const built = bytes;
  console.log(
    `MANIFEST_CONSISTENT|MANIFEST=${manifestRel}|version=${manifest.version}` +
      `|size=${built.length}|sha256=${digest.slice(0, 8)}…|mirror=${withMirror ? 'verified' : 'not-fetched'}`
  );
}

if (withMirror && !deferred) {
  verifyMirror().then(() => summarize(), (err) => {
    drift.push({
      field: 'mirror_url',
      expected: 'a readable asset',
      found: String(err && err.message),
    });
    summarize();
  });
} else {
  summarize();
}
