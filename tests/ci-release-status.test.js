'use strict';
/**
 * A candidate/approved push cannot match the latest published tag and release yet. The release job
 * must run the ordinary doctor for that state and reserve doctor --release for tagged/published
 * manifests; otherwise every pre-release push leaves main red without a tag or publication.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Normalize CRLF so the source regexes match on Windows checkouts too (git stores this file as LF).
const WORKFLOW = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'test.yml'), 'utf8').replace(/\r\n/g, '\n');
const START = WORKFLOW.indexOf('\n  release:');
const RELEASE = START >= 0 ? WORKFLOW.slice(START) : '';

test('the release job reads the manifest status before choosing a gate', () => {
  assert.ok(START > 0, 'the release job has a stable sentinel');
  assert.match(RELEASE, /id: manifest/, 'the status is exposed as a step output');
  assert.match(
    RELEASE,
    /node -p "require\('\.\/docs\/releases\/' \+ require\('\.\/package\.json'\)\.version \+ '\.json'\)\.status"/,
    'the status comes from the manifest for the version package.json ships'
  );
  assert.match(RELEASE, /echo "status=\$status" >> "\$GITHUB_OUTPUT"/, 'the status reaches the later step conditions');
});

test('candidate and approved manifests get governance checks, not a tag/release claim', () => {
  const candidate = RELEASE.indexOf('Governance checks for an unpublished manifest');
  const tagged = RELEASE.indexOf('Manifest matches the tag, GitHub release and asset');
  assert.ok(candidate > 0 && tagged > candidate, 'the unpublished gate runs before the tag gate');

  const candidateStep = RELEASE.slice(candidate, tagged);
  assert.match(
    candidateStep,
    /if: steps\.manifest\.outputs\.status == 'candidate' \|\| steps\.manifest\.outputs\.status == 'approved'/,
    'only the two pre-tag statuses take the ordinary path'
  );
  assert.match(candidateStep, /run: bash \.promptkit\/scripts\/check-doctor\.sh\n/, 'it runs the ordinary doctor');
  assert.doesNotMatch(candidateStep, /--release/, 'an unpublished manifest is never called published');

  const taggedStep = RELEASE.slice(tagged);
  assert.match(
    taggedStep,
    /if: steps\.manifest\.outputs\.status == 'tagged' \|\| steps\.manifest\.outputs\.status == 'published'/,
    'the full gate is limited to a tagged or published manifest'
  );
  assert.match(taggedStep, /run: bash \.promptkit\/scripts\/check-doctor\.sh --release/, 'the full gate is retained');
});
