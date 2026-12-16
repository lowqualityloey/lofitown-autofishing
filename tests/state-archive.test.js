'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'state-archive.js');
const { localToday } = require('../scripts/state-archive.js');

// The flush moves whole rows, so the fixture keeps one row per session and a marker word in each
// row to prove which side of the boundary it landed on.
const STATE = `# Project State & Living Execution Tracker

## 1. Executive Summary & Current Position
- **Status**: fixture status stays put
<!-- RELEASE-STATUS:START -->
version: 9.9.9
tag: v9.9.9
status: published
<!-- RELEASE-STATUS:END -->
---

## 2. Milestone & Task Progress
- [ ] Open item stays open
---

## 5. Known Blockers, Risks & Open Questions
- **Blockers**: none; this paragraph stays put
---

## 8. Session Continuity Log
Archive boundary: \`state-retention:\` in \`PROMPTKIT.md\` (§0).
| Date | Engineer / Agent | Milestone / Focus | Key Changes & Artifacts |
| :--- | :--- | :--- | :--- |
| 2026-12-01 | A | oldest | marker oldest-eight |
| 2026-12-05 | A | today | marker today-eight |
| 2026-12-10 | A | recent | marker recent-eight |
| 2026-12-14 | A | newest | marker newest-eight |

---

## 9. Session Spend Ledger
| Session | Turns | Measured in/out | Estimated context payload | Note |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-01 (oldest) | not tracked | n/a | not measured | marker oldest-nine |
| 2026-12-05 (today) | not tracked | n/a | not measured | marker today-nine |
| 2026-12-10 (recent) | not tracked | n/a | not measured | marker recent-nine |
`;

const ARCHIVE = `# Archived Project State

## Archived 2026-01-01

earlier history stays put
`;

const PROFILE = `# fixture profile

state-guard: lines=500 tokens=6000 commits=25
`;

// Two §9 rows with no §8 session, so only the 30-day rule can move them. Against TODAY = 2026-12-05
// the first row is exactly 30 days old (stays) and the second is 31 days old (moves).
const STATE_STALE = STATE.replace(
  '| 2026-12-10 (recent) | not tracked | n/a | not measured | marker recent-nine |\n',
  '| 2026-12-10 (recent) | not tracked | n/a | not measured | marker recent-nine |\n' +
    '| 2026-11-05 (30 days old) | not tracked | n/a | not measured | marker thirty-days |\n' +
    '| 2026-11-04 (31 days old) | not tracked | n/a | not measured | marker thirty-one-days |\n'
);

// One §8 row on 2026-12-14 is archived while two later same-day rows stay live (the two newest).
// The §9 ledger has a row for each same-day session; only the spend row whose session label
// matches the archived §8 row may move.
const STATE_SAME_DAY = STATE.replace(
  '| 2026-12-01 | A | oldest | marker oldest-eight |\n' +
    '| 2026-12-05 | A | today | marker today-eight |\n' +
    '| 2026-12-10 | A | recent | marker recent-eight |\n' +
    '| 2026-12-14 | A | newest | marker newest-eight |',
  '| 2026-12-01 | A | oldest | marker oldest-eight |\n' +
    '| 2026-12-05 | A | today | marker today-eight |\n' +
    '| 2026-12-14 | A | same-day archived | marker same-day-archived-eight |\n' +
    '| 2026-12-14 | A | same-day kept | marker same-day-kept-eight |\n' +
    '| 2026-12-14 | A | newest | marker newest-eight |'
).replace(
  '| 2026-12-10 (recent) | not tracked | n/a | not measured | marker recent-nine |\n',
  '| 2026-12-10 (recent) | not tracked | n/a | not measured | marker recent-nine |\n' +
    '| 2026-12-14 (same-day archived) | not tracked | n/a | not measured | marker same-day-archived-nine |\n' +
    '| 2026-12-14 (same-day kept) | not tracked | n/a | not measured | marker same-day-kept-nine |\n' +
    '| 2026-12-14 (newest) | not tracked | n/a | not measured | marker newest-nine |\n' +
    '| 2026-12-14 | not tracked | n/a | not measured | marker same-day-bare-nine |\n'
);

/** @param {string} today @param {string} [stateText] @returns {string} a temp root with docs/STATE.md, docs/STATE-ARCHIVE.md and PROMPTKIT.md */
function makeRoot(today, stateText) {
  void today;
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'state-archive-'));
  fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs', 'STATE.md'), stateText === undefined ? STATE : stateText);
  fs.writeFileSync(path.join(root, 'docs', 'STATE-ARCHIVE.md'), ARCHIVE);
  fs.writeFileSync(path.join(root, 'PROMPTKIT.md'), PROFILE);
  return root;
}

/** The calendar date in a named timezone, so a test can pin the local day. @param {string} tz */
function tzToday(tz) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const part = (type) => parts.find((p) => p.type === type).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** Move a `YYYY-MM-DD` by whole days. @param {string} iso @param {number} days */
function shiftDays(iso, days) {
  const parts = iso.split('-').map(Number);
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days)).toISOString().slice(0, 10);
}

/** @param {string} root @param {string} today */
function flush(root, today) {
  return spawnSync(process.execPath, [SCRIPT, `--root=${root}`, `--today=${today}`], { encoding: 'utf8' });
}

/** @param {string} root */
const readState = (root) => fs.readFileSync(path.join(root, 'docs', 'STATE.md'), 'utf8');
/** @param {string} root */
const readArchive = (root) => fs.readFileSync(path.join(root, 'docs', 'STATE-ARCHIVE.md'), 'utf8');

/** Text between two headings, so a byte-for-byte claim covers everything inside. @param {string} text */
function between(text, heading, nextHeading) {
  const start = text.indexOf(heading);
  const end = text.indexOf(nextHeading, start);
  assert.ok(start >= 0 && end > start, `fixture has both ${heading} and ${nextHeading}`);
  return text.slice(start, end);
}

// Today is a middle row on purpose: the two newest rows stay by date, and today's row stays even
// though it is not among them.
const TODAY = '2026-12-05';

test('keeps the two newest §8 rows and today\'s row, and moves the rest', (t) => {
  const root = makeRoot(TODAY);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const run = flush(root, TODAY);
  assert.equal(run.status, 0, run.stderr);
  const state = readState(root);

  assert.match(state, /marker newest-eight/);
  assert.match(state, /marker recent-eight/);
  assert.match(state, /marker today-eight/, 'the session in progress is never archived');
  assert.doesNotMatch(state, /marker oldest-eight/, 'the oldest row moved to the archive');

  const archive = readArchive(root);
  assert.match(archive, /## Archived 2026-12-05/);
  assert.match(archive, /marker oldest-eight/, 'the archived row is preserved byte-for-byte');
  assert.match(archive, /\| Date \| Engineer \/ Agent \|/, 'the archived block keeps its table header');

  // No summary row is added: the table the tool compacts does not grow, and the archive intro
  // carries the record of the move.
  assert.doesNotMatch(state, /pk:checkpoint archival flush/);
  assert.match(archive, /Pre-flush `docs\/STATE\.md`: \d+ lines \/ \d+ tok/);
  const section8 = state.slice(state.indexOf('## 8.'), state.indexOf('## 9.'));
  const keptRows = section8.split('\n').filter((line) => /^\| 2026-12-/.test(line));
  assert.equal(keptRows.length, 3, 'three §8 rows survive and none is a flush record');
});

test('§9 follows the sessions whose §8 row was archived', (t) => {
  const root = makeRoot(TODAY);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  assert.equal(flush(root, TODAY).status, 0);
  const state = readState(root);
  const archive = readArchive(root);

  assert.doesNotMatch(state, /marker oldest-nine/, 'its §8 session was archived');
  assert.match(state, /marker today-nine/);
  assert.match(state, /marker recent-nine/);
  assert.match(archive, /marker oldest-nine/, 'the §9 row moved with its session');
  assert.match(archive, /### Section 9 — Session Spend Ledger/);
});

test('§9 archives only the same-day spend row matching an archived §8 session', (t) => {
  const root = makeRoot(TODAY, STATE_SAME_DAY);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const run = flush(root, TODAY);
  assert.equal(run.status, 0, run.stderr);
  const state = readState(root);
  const archive = readArchive(root);
  const section9 = state.slice(state.indexOf('## 9.'));

  assert.doesNotMatch(section9, /marker same-day-archived-nine/);
  assert.match(archive, /marker same-day-archived-nine/, 'the matching §8 session was archived');
  assert.match(section9, /marker same-day-kept-nine/, 'another same-day session stays live');
  assert.doesNotMatch(archive, /marker same-day-kept-nine/);
  assert.match(section9, /marker newest-nine/, 'the newest same-day session stays live');
  assert.doesNotMatch(archive, /marker newest-nine/);
  assert.match(section9, /marker same-day-bare-nine/, 'a bare date cannot pick between same-day sessions');
  assert.doesNotMatch(archive, /marker same-day-bare-nine/);
  assert.doesNotMatch(section9, /marker oldest-nine/);
  assert.match(archive, /marker oldest-nine/, 'the older matching session still moves');
});

test('§9 pairs same-day label variants by a unique version', (t) => {
  const state = STATE.replace(
    '| 2026-12-01 | A | oldest | marker oldest-eight |',
    '| 2026-12-01 | A | 3.9.110 published | marker oldest-eight |'
  ).replace(
    '| 2026-12-01 (oldest) | not tracked | n/a | not measured | marker oldest-nine |',
    '| 2026-12-01 (3.9.110 candidate) | not tracked | n/a | not measured | marker oldest-nine |'
  );
  const root = makeRoot(TODAY, state);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const run = flush(root, TODAY);
  assert.equal(run.status, 0, run.stderr);
  assert.doesNotMatch(readState(root), /marker oldest-nine/);
  assert.match(readArchive(root), /marker oldest-nine/, 'the unique same-day version pairs the spend row');
});

test('§9 pairs a bare-date row only when one §8 session exists on that date', (t) => {
  const state = STATE.replace(
    '| 2026-12-01 (oldest) | not tracked | n/a | not measured | marker oldest-nine |',
    '| 2026-12-01 | not tracked | n/a | not measured | marker oldest-nine |'
  );
  const root = makeRoot(TODAY, state);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const run = flush(root, TODAY);
  assert.equal(run.status, 0, run.stderr);
  assert.doesNotMatch(readState(root), /marker oldest-nine/);
  assert.match(readArchive(root), /marker oldest-nine/, 'an unambiguous bare date follows its session');
});

test('§9 pairs labels that contain escaped pipes', (t) => {
  const state = STATE.replace(
    '| 2026-12-01 | A | oldest | marker oldest-eight |',
    '| 2026-12-01 | A | same\\|day archived | marker oldest-eight |'
  ).replace(
    '| 2026-12-01 (oldest) | not tracked | n/a | not measured | marker oldest-nine |',
    '| 2026-12-01 (same\\|day archived) | not tracked | n/a | not measured | marker oldest-nine |'
  );
  const root = makeRoot(TODAY, state);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const run = flush(root, TODAY);
  assert.equal(run.status, 0, run.stderr);
  assert.doesNotMatch(readState(root), /marker oldest-nine/);
  assert.match(readArchive(root), /marker oldest-nine/, 'escaped pipes stay inside the label cell');
});

test('§9 leaves a malformed session label live', (t) => {
  const state = STATE.replace(
    '| 2026-12-01 (oldest) | not tracked | n/a | not measured | marker oldest-nine |',
    '| 2026-12-01 (oldest) extra | not tracked | n/a | not measured | marker oldest-nine |'
  );
  const root = makeRoot(TODAY, state);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const run = flush(root, TODAY);
  assert.equal(run.status, 0, run.stderr);
  assert.match(readState(root), /marker oldest-nine/);
  assert.doesNotMatch(readArchive(root), /marker oldest-nine/);
});

test('§9 does not pair by version when two same-day §8 sessions share it', (t) => {
  const state = STATE.replace(
    '| 2026-12-14 | A | newest | marker newest-eight |',
    '| 2026-12-14 | A | 3.9.110 published | marker same-day-archived-eight |\n' +
      '| 2026-12-14 | A | 3.9.110 kept | marker same-day-kept-eight |\n' +
      '| 2026-12-14 | A | newest | marker newest-eight |'
  ).replace(
    '| 2026-12-10 (recent) | not tracked | n/a | not measured | marker recent-nine |\n',
    '| 2026-12-10 (recent) | not tracked | n/a | not measured | marker recent-nine |\n' +
      '| 2026-12-14 (3.9.110 candidate) | not tracked | n/a | not measured | marker duplicate-version-nine |\n'
  );
  const root = makeRoot(TODAY, state);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const run = flush(root, TODAY);
  assert.equal(run.status, 0, run.stderr);
  assert.match(readState(root), /marker duplicate-version-nine/);
  assert.doesNotMatch(readArchive(root), /marker duplicate-version-nine/);
});

test('leaves §1, the RELEASE-STATUS block and §5 byte-identical', (t) => {
  const root = makeRoot(TODAY);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const before = readState(root);
  assert.equal(flush(root, TODAY).status, 0);
  const after = readState(root);

  assert.equal(between(after, '## 1. Executive', '## 2.'), between(before, '## 1. Executive', '## 2.'));
  assert.match(after, /<!-- RELEASE-STATUS:START -->\nversion: 9\.9\.9\ntag: v9\.9\.9\nstatus: published\n<!-- RELEASE-STATUS:END -->/);
  assert.equal(between(after, '## 5. Known Blockers', '## 8.'), between(before, '## 5. Known Blockers', '## 8.'));
});

test('a second run does nothing', (t) => {
  const root = makeRoot(TODAY);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  assert.equal(flush(root, TODAY).status, 0);
  const stateAfterFirst = readState(root);
  const archiveAfterFirst = readArchive(root);

  const second = flush(root, TODAY);
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /nothing eligible/);
  assert.equal(readState(root), stateAfterFirst, 'STATE.md is untouched');
  assert.equal(readArchive(root), archiveAfterFirst, 'the archive is untouched');

  const headings = readArchive(root).match(/^## Archived /gm) || [];
  assert.equal(headings.length, 2, 'the same-day section is not duplicated');
});

test('keeps the two newest rows, so older rows that share a date still move', (t) => {
  // Three sessions on one date and today's session: the two newest ROWS stay, so the first two
  // same-day rows move. Keeping the two newest DATES would leave all four live.
  const sameDay = STATE.replace(
    '| 2026-12-01 | A | oldest | marker oldest-eight |\n' +
      '| 2026-12-05 | A | today | marker today-eight |\n' +
      '| 2026-12-10 | A | recent | marker recent-eight |\n' +
      '| 2026-12-14 | A | newest | marker newest-eight |',
    '| 2026-12-10 | A | first | marker same-a |\n' +
      '| 2026-12-10 | A | second | marker same-b |\n' +
      '| 2026-12-10 | A | third | marker same-c |\n' +
      '| 2026-12-11 | A | today | marker today-row |'
  );
  const root = makeRoot('2026-12-11', sameDay);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  assert.equal(flush(root, '2026-12-11').status, 0);
  const state = readState(root);
  const archive = readArchive(root);
  const section8 = state.slice(state.indexOf('## 8.'), state.indexOf('## 9.'));

  assert.doesNotMatch(section8, /marker same-a/, 'an older same-day row moves');
  assert.doesNotMatch(section8, /marker same-b/);
  assert.match(section8, /marker same-c/, 'the last same-day row is one of the two newest rows');
  assert.match(section8, /marker today-row/, "today's row is never archived");

  assert.match(archive, /marker same-a/);
  assert.match(archive, /marker same-b/);
  assert.doesNotMatch(archive, /marker same-c/);
  assert.equal(section8.split('\n').filter((line) => /^\| 2026-12-/.test(line)).length, 2);
});

test('the default date is the local calendar date, not the UTC date', () => {
  // Local clock times near midnight: both must report the local day they belong to.
  assert.equal(localToday(new Date(2026, 11, 14, 0, 5)), '2026-12-14', 'just after local midnight');
  assert.equal(localToday(new Date(2026, 11, 14, 23, 55)), '2026-12-14', 'just before local midnight');
  assert.equal(localToday(new Date(2026, 0, 9, 12, 0)), '2026-01-09', 'month and day are zero-padded');

  // An instant built from UTC parts must be reported with the local date for that instant.
  const utcInstant = new Date(Date.UTC(2026, 0, 1, 12, 0));
  const localParts = [utcInstant.getFullYear(), utcInstant.getMonth() + 1, utcInstant.getDate()];
  const expected = localParts.map((n, i) => (i === 0 ? String(n) : String(n).padStart(2, '0'))).join('-');
  assert.equal(localToday(utcInstant), expected);
});

test('today\'s row survives when the clock is near midnight in a timezone ahead of UTC', (t) => {
  // Pacific/Kiritimati is UTC+14, so for most of the day its local date is already tomorrow in UTC.
  // A UTC default would fail to match today's row and archive the session in progress.
  const tz = 'Pacific/Kiritimati';
  const today = tzToday(tz);
  const state = STATE.replace(
    '| 2026-12-01 | A | oldest | marker oldest-eight |\n' +
      '| 2026-12-05 | A | today | marker today-eight |\n' +
      '| 2026-12-10 | A | recent | marker recent-eight |\n' +
      '| 2026-12-14 | A | newest | marker newest-eight |',
    `| ${shiftDays(today, -3)} | A | older | marker oldest-eight |\n` +
      `| ${today} | A | today | marker today-eight |\n` +
      `| ${shiftDays(today, 1)} | A | next | marker recent-eight |\n` +
      `| ${shiftDays(today, 2)} | A | later | marker newest-eight |`
  );
  const root = makeRoot(today, state);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const run = spawnSync(process.execPath, [SCRIPT, `--root=${root}`], {
    encoding: 'utf8',
    env: { ...process.env, TZ: tz },
  });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, new RegExp(`today=${today}`), 'the default date is the local date');

  const state8 = readState(root).slice(readState(root).indexOf('## 8.'), readState(root).indexOf('## 9.'));
  assert.match(state8, /marker today-eight/, 'the session in progress is never archived');
  assert.doesNotMatch(state8, /marker oldest-eight/);
  assert.match(state8, /marker recent-eight/);
  assert.match(state8, /marker newest-eight/);
});

test('archives a §9 row older than 30 days and keeps the one at exactly 30 days', (t) => {
  const root = makeRoot(TODAY, STATE_STALE);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  assert.equal(flush(root, TODAY).status, 0);
  const state = readState(root);
  const archive = readArchive(root);

  assert.doesNotMatch(state, /marker thirty-one-days/, '31 days old: stale, so it moves');
  assert.match(archive, /marker thirty-one-days/);
  assert.match(state, /marker thirty-days/, 'exactly 30 days old is not stale');
  assert.doesNotMatch(archive, /marker thirty-days/);

  // It moved on age alone: no §8 row in this fixture carries either date.
  assert.doesNotMatch(archive, /\| 2026-11-04 \|/);
  assert.doesNotMatch(archive, /\| 2026-11-05 \|/);
});

test('archives the leading checked §2 run and keeps the open item', (t) => {
  const checked = STATE.replace(
    '- [ ] Open item stays open',
    '- [x] Done item one\n- [x] Done item two\n- [ ] Open item stays open'
  );
  const root = makeRoot(TODAY, checked);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  assert.equal(flush(root, TODAY).status, 0);
  const state = readState(root);
  const archive = readArchive(root);

  assert.match(state, /## 2\. Milestone & Task Progress/, 'the section heading stays');
  assert.match(state, /- \[ \] Open item stays open/, 'an open item is never archived');
  assert.doesNotMatch(state, /Done item one/);
  assert.doesNotMatch(state, /Done item two/);

  assert.match(archive, /### Section 2 — Completed Milestones & Tasks/);
  const block = archive.slice(archive.indexOf('### Section 2'), archive.indexOf('### Section 8'));
  assert.match(block, /- \[x\] Done item one/);
  assert.match(block, /- \[x\] Done item two/);
  assert.equal(block.match(/- \[x\]/g).length, 2, 'only the leading checked run moves');
  assert.doesNotMatch(block, /Open item stays open/);
});

test('exits 2 and writes nothing when the §8 and §9 tables are absent', (t) => {
  const noTables =
    '# State\n\n## 1. Executive Summary & Current Position\n- **Status**: fixture\n---\n\n' +
    '## 2. Milestone & Task Progress\n- [ ] Open item stays open\n';
  const root = makeRoot(TODAY, noTables);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const before = { state: readState(root), archive: readArchive(root) };
  const run = flush(root, TODAY);

  assert.equal(run.status, 2, 'the documented exit code for missing tables');
  assert.match(run.stderr, /§8 Session Continuity Log table and §9 Session Spend Ledger table not found/);
  assert.equal(readState(root), before.state, 'STATE.md is untouched');
  assert.equal(readArchive(root), before.archive, 'the archive is untouched');
});

test('exits 2 when one section heading carries no table', (t) => {
  const noTable =
    '# State\n\n## 8. Session Continuity Log\nNo table in this section.\n---\n\n' +
    '## 9. Session Spend Ledger\n| Session | Turns |\n| :--- | :--- |\n| 2026-12-01 (old) | not tracked |\n';
  const root = makeRoot(TODAY, noTable);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const run = flush(root, TODAY);

  assert.equal(run.status, 2);
  assert.match(run.stderr, /§8 Session Continuity Log table not found/);
  assert.doesNotMatch(run.stderr, /§9/, 'the §9 table is present, so it is not named');
});

test('refuses a future --today that would archive the session in progress', (t) => {
  // Rows: today's session sits outside the two newest, so a future day would archive it.
  const real = localToday();
  const state = STATE.replace(
    '| 2026-12-01 | A | oldest | marker oldest-eight |\n' +
      '| 2026-12-05 | A | today | marker today-eight |\n' +
      '| 2026-12-10 | A | recent | marker recent-eight |\n' +
      '| 2026-12-14 | A | newest | marker newest-eight |',
    `| ${shiftDays(real, -5)} | A | older | marker oldest-eight |\n` +
      `| ${real} | A | live | marker live-eight |\n` +
      `| ${shiftDays(real, 1)} | A | next | marker recent-eight |\n` +
      `| ${shiftDays(real, 2)} | A | later | marker newest-eight |`
  );
  const root = makeRoot(real, state);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const before = { state: readState(root), archive: readArchive(root) };
  const run = flush(root, shiftDays(real, 10));

  assert.equal(run.status, 3, 'the documented refusal code');
  assert.match(run.stderr, /later than the local date/);
  assert.match(run.stderr, /session in progress/);
  assert.match(run.stderr, /--allow-future-today/);
  assert.equal(readState(root), before.state, 'STATE.md is untouched');
  assert.equal(readArchive(root), before.archive, 'the archive is untouched');
});

test('--allow-future-today runs the simulation and still warns', (t) => {
  const real = localToday();
  const state = STATE.replace(
    '| 2026-12-01 | A | oldest | marker oldest-eight |\n' +
      '| 2026-12-05 | A | today | marker today-eight |\n' +
      '| 2026-12-10 | A | recent | marker recent-eight |\n' +
      '| 2026-12-14 | A | newest | marker newest-eight |',
    `| ${shiftDays(real, -5)} | A | older | marker oldest-eight |\n` +
      `| ${real} | A | live | marker live-eight |\n` +
      `| ${shiftDays(real, 1)} | A | next | marker recent-eight |\n` +
      `| ${shiftDays(real, 2)} | A | later | marker newest-eight |`
  );
  const root = makeRoot(real, state);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const run = spawnSync(
    process.execPath,
    [SCRIPT, `--root=${root}`, `--today=${shiftDays(real, 10)}`, '--allow-future-today'],
    { encoding: 'utf8' }
  );

  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stderr, /simulation, not a real flush/);
  assert.match(run.stderr, /accepted by --allow-future-today/);
  assert.match(readState(root), /marker recent-eight/, 'the simulation flushed as asked');
  assert.doesNotMatch(readState(root), /marker live-eight/, 'the simulated flush archived the live row');
});

test('warns but proceeds when a future --today archives nothing in progress', (t) => {
  const real = localToday();
  const state = STATE.replace(
    '| 2026-12-01 | A | oldest | marker oldest-eight |\n' +
      '| 2026-12-05 | A | today | marker today-eight |\n' +
      '| 2026-12-10 | A | recent | marker recent-eight |\n' +
      '| 2026-12-14 | A | newest | marker newest-eight |',
    `| ${shiftDays(real, -5)} | A | older | marker oldest-eight |\n` +
      `| ${shiftDays(real, 1)} | A | next | marker recent-eight |\n` +
      `| ${shiftDays(real, 2)} | A | later | marker newest-eight |`
  );
  const root = makeRoot(real, state);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const run = flush(root, shiftDays(real, 10));

  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stderr, /simulation, not a real flush/);
  assert.doesNotMatch(run.stderr, /accepted by --allow-future-today/);
  assert.match(readArchive(root), /marker oldest-eight/);
});

test('--dry-run reports the plan and writes nothing', (t) => {
  const root = makeRoot(TODAY);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const before = { state: readState(root), archive: readArchive(root) };
  const run = spawnSync(process.execPath, [SCRIPT, `--root=${root}`, `--today=${TODAY}`, '--dry-run'], { encoding: 'utf8' });

  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /PRE {2}lines=\d+ tokens=\d+/);
  assert.match(run.stdout, /dry run, nothing written/);
  assert.equal(readState(root), before.state);
  assert.equal(readArchive(root), before.archive);
});

test('prints pre and post line and token counts and the guard verdict', (t) => {
  const root = makeRoot(TODAY);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const run = flush(root, TODAY);
  assert.equal(run.status, 0, run.stderr);

  const pre = /PRE {2}lines=(\d+) tokens=(\d+)/.exec(run.stdout);
  const post = /POST lines=(\d+) tokens=(\d+)/.exec(run.stdout);
  assert.ok(pre, 'PRE line is printed');
  assert.ok(post, 'POST line is printed');
  assert.equal(Number(pre[1]), STATE.split('\n').length - 1, 'pre line count matches the fixture');
  assert.equal(Number(post[1]), readState(root).split('\n').length - 1, 'post line count matches the file');
  assert.match(run.stdout, /state-freshness: OK — \d+\/500 lines/);
});
