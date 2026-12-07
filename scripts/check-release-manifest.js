#!/usr/bin/env node
// @ts-check
/**
 * Fail when the release manifest falls behind what actually ships.
 *
 * validate-release-manifest.sh checks the manifest's shape and that every
 * RELEASE-STATUS owner block projects it. Neither notices a manifest still
 * naming 3.9.104 while package.json and dist/ moved on, nor an asset size and
 * hash taken before the last build. This compares the manifest with the two
 * things a release is: the version package.json ships, and the bytes under
 * dist/ that get uploaded. With --mirror it also downloads mirror_url and compares its size
 * and SHA-256 with the manifest: doctor records that URL but never fetches it.
 *
 * Exit 0 consistent, 1 drift, 2 usage or input error.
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

const manifests = fs.existsSync(RELEASES)
  ? fs.readdirSync(RELEASES).filter((name) => name.endsWith('.json')).sort()
  : [];
if (manifests.length !== 1) {
  console.error(
    'MANIFEST_DRIFT|manifest_count|expected=1|found=' + manifests.length +
      '|keep one docs/releases/*.json current and archive older manifests'
  );
  process.exit(2);
}

const manifestRel = path.join('docs', 'releases', manifests[0]);
const manifest = JSON.parse(fs.readFileSync(path.join(RELEASES, manifests[0]), 'utf8'));
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

if (!fs.existsSync(DIST)) {
  console.error('MANIFEST_DRIFT|asset_path|expected=' + DIST_REL + '|found=missing');
  process.exit(2);
}
const bytes = fs.readFileSync(DIST);
const digest = crypto.createHash('sha256').update(bytes).digest('hex');

check('version', pkg.version, manifest.version);
check('tag', 'v' + manifest.version, manifest.tag);
check('asset_path', DIST_REL, manifest.asset_path);
check('asset_size_bytes', bytes.length, manifest.asset_size_bytes);
check('asset_sha256', digest, manifest.asset_sha256);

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

function summarize() {
  if (drift.length) {
    for (const item of drift) {
      console.error(
        `MANIFEST_DRIFT|${item.field}|expected=${item.expected}|found=${item.found}`
      );
    }
    console.error(`FAILED|MANIFEST=${manifestRel}|ERRORS=${drift.length}`);
    process.exit(1);
  }
  console.log(
    `MANIFEST_CONSISTENT|MANIFEST=${manifestRel}|version=${manifest.version}` +
      `|size=${bytes.length}|sha256=${digest.slice(0, 8)}…|mirror=${withMirror ? 'verified' : 'not-fetched'}`
  );
}

if (withMirror) {
  verifyMirror().then(summarize, (err) => {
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
