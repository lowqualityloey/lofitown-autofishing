#!/usr/bin/env node
// @ts-check
/**
 * Flush finished rows out of docs/STATE.md into docs/STATE-ARCHIVE.md.
 *
 * `pk:checkpoint` used to move these blocks by hand, and each run had to infer the boundary from
 * an older `## Archived` section. PROMPTKIT.md now states the rule (`state-retention:` in §0) and
 * this script applies it mechanically:
 *
 *   - §8 Session Continuity Log: archive every finished row except the two newest. Rows sharing a
 *     date count separately, so an older same-day row can move. A row dated today is the session
 *     in progress, so it is never archived.
 *   - §9 Session Spend Ledger: archive the row of a session whose matching §8 row was archived:
 *     same date and Milestone / Focus label, or the same version when it is the only §8 session
 *     for that version on the date. Any row older than 30 days also moves.
 *   - §2 Milestone & Task Progress: archive a leading run of checked (`- [x]`) items only.
 *   - Never touched: §1, §3, §4, §4A, §5, §6, §7 and the RELEASE-STATUS block. §5 is exempt by
 *     design, as PROMPTKIT.md §0 `state-retention:` states: "resolved" has no machine-readable
 *     marker there, so an owner removes a resolved blocker by hand.
 *
 * Blocks move byte-for-byte under `## Archived <today>` in live-file order: no renumber, re-sort,
 * reword or re-wrap. Only whole rows move, so the tables stay contiguous. The flush adds no
 * summary row to the table it compacts: the archive intro records what moved and the pre-flush
 * size, and the script prints the pre- and post-flush line and token counts.
 *
 *   node scripts/state-archive.js [--dry-run] [--today=YYYY-MM-DD] [--allow-future-today] [--root=<path>]
 *
 * A `--today` later than the real local date is a simulation: it makes every live row look finished.
 * If that would archive a §8 row dated the real local today — the session in progress — the script
 * refuses with exit 3, because the in-progress row is the one the retention rule protects. Pass
 * --allow-future-today to run the simulation anyway, for example on a copy; it still warns.
 *
 * Exit 0 when it wrote or found nothing eligible (both are successful), 1 on input trouble, 2 when
 * the STATE tables it needs are missing, 3 when a future --today would archive the session in
 * progress. --dry-run prints the plan and writes nothing.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const KEEP_S8 = 2;
const STALE_DAYS = 30;
const GUARD_LINES_DEFAULT = 500;
const GUARD_TOKENS_DEFAULT = 6000;

/** The token estimate the doctor and the state guard use: (bytes + 2) / 4. @param {number} bytes */
function tokensFor(bytes) {
  return Math.floor((bytes + 2) / 4);
}

/** Leading `YYYY-MM-DD` of a table row, or null. @param {string} line */
function dateOf(line) {
  const m = /^\|\s*(\d{4}-\d{2}-\d{2})/.exec(line);
  return m ? m[1] : null;
}

/**
 * Split a markdown table row into trimmed cells. Escaped pipes stay inside their cell.
 * @param {string} line
 * @returns {string[]}
 */
function cellsOf(line) {
  /** @type {string[]} */
  const cells = [];
  let cell = '';
  for (const ch of line) {
    if (ch !== '|') {
      cell += ch;
      continue;
    }
    let slashes = 0;
    while (slashes < cell.length && cell[cell.length - 1 - slashes] === '\\') slashes += 1;
    if (slashes % 2 === 1) {
      cell = cell.slice(0, -1) + '|';
      continue;
    }
    cells.push(cell.trim());
    cell = '';
  }
  cells.push(cell.trim());
  if (cells.length > 0 && cells[0] === '') cells.shift();
  if (cells.length > 0 && cells[cells.length - 1] === '') cells.pop();
  return cells;
}

/** Milestone / Focus cell of a §8 row (third table cell). @param {string} line */
function focusOf(line) {
  return cellsOf(line)[2] || '';
}

/** Normalized session label used to pair §8 and §9 rows. @param {string} label */
function sessionLabel(label) {
  return label.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Release version token (for example 3.9.110) in a session label, or empty. @param {string} label */
function versionOf(label) {
  const m = /\bv?(\d+\.\d+\.\d+)\b/.exec(label);
  return m ? m[1] : '';
}

/**
 * Leading date and optional parenthetical session label of a §9 row.
 * A cell with trailing text after the label is marked malformed so it cannot match a §8 row.
 * @param {string} line
 * @returns {{date: string, label: string, malformed: boolean}|null}
 */
function sessionOf(line) {
  const cells = cellsOf(line);
  const cell = cells[0] || '';
  const m = /^(\d{4}-\d{2}-\d{2})(?:\s+(.*))?$/.exec(cell);
  if (!m) return null;
  const rest = (m[2] || '').trim();
  if (!rest) return { date: m[1], label: '', malformed: false };
  const label = /^\((.*)\)$/.exec(rest);
  if (!label) return { date: m[1], label: '', malformed: true };
  return { date: m[1], label: label[1].trim(), malformed: false };
}

/**
 * The local calendar date as `YYYY-MM-DD`. The UTC date would be wrong near local midnight: it can
 * already be tomorrow, and then the session in progress would not match its own row and would be
 * archived. Accepts a Date so a test can pin the instant.
 * @param {Date} [now]
 */
function localToday(now = new Date()) {
  const year = String(now.getFullYear());
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Whole days for a `YYYY-MM-DD` string. @param {string} iso */
function dayNumber(iso) {
  return Math.floor(Date.parse(iso + 'T00:00:00Z') / 86400000);
}

/** Line count that ignores a single trailing newline, matching `wc -l` on a clean file. @param {string} text */
function countLines(text) {
  if (text === '') return 0;
  return text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
}

/**
 * Start and end line index of every numbered `## N.` / `## NA.` section.
 * @param {string[]} lines
 * @returns {Record<string, {start: number, end: number}>}
 */
function sectionBounds(lines) {
  /** @type {number[]} */
  const heads = [];
  for (let i = 0; i < lines.length; i++) if (/^##\s/.test(lines[i])) heads.push(i);
  /** @type {Record<string, {start: number, end: number}>} */
  const out = {};
  for (let h = 0; h < heads.length; h++) {
    const start = heads[h];
    const m = /^##\s+(\d+A?)\.\s/.exec(lines[start]);
    if (!m) continue;
    out[m[1]] = { start, end: h + 1 < heads.length ? heads[h + 1] : lines.length };
  }
  return out;
}

/**
 * The header line and the data-row range of the first table under a header pattern.
 * @param {string[]} lines
 * @param {{start: number, end: number}} section
 * @param {RegExp} headerPattern
 * @returns {{header: number, first: number, last: number}|null}
 */
function tableRows(lines, section, headerPattern) {
  let i = section.start;
  for (; i < section.end; i++) if (headerPattern.test(lines[i])) break;
  if (i >= section.end) return null;
  let j = i + 1;
  while (j < section.end && /^\|\s*:?-{2,}/.test(lines[j])) j++;
  const first = j;
  while (j < section.end && lines[j].startsWith('|')) j++;
  return j === first ? null : { header: i, first, last: j - 1 };
}

/**
 * Whether a §9 row pairs with an archived §8 session on the same date. Exact normalized labels
 * match first; otherwise a unique same-day version token pairs label variants. Bare-date rows
 * match only when a single §8 session exists on that date; malformed labels never match.
 * @param {{date: string, label: string, malformed: boolean}} session
 * @param {{label: string, version: string, archived: boolean}[]} sameDate
 */
function matchesArchivedSession(session, sameDate) {
  if (session.malformed) return false;
  const label = sessionLabel(session.label);
  if (!label) return sameDate.length === 1 && sameDate[0].archived;
  if (sameDate.some((row) => row.archived && row.label === label)) return true;
  const version = versionOf(label);
  if (!version) return false;
  const sameVersion = sameDate.filter((row) => row.version === version);
  return sameVersion.length === 1 && sameVersion[0].archived;
}

/**
 * Decide which lines move. Pure: takes the STATE lines and returns indices plus what it archived.
 * @param {string[]} lines
 * @param {{today: string, staleDays: number}} opts
 * @returns {{s8: number[], s9: number[], s2: number[]}}
 */
function planFlush(lines, opts) {
  const sections = sectionBounds(lines);
  /** @type {number[]} */
  const s8 = [];
  /** @type {number[]} */
  const s9 = [];
  /** @type {number[]} */
  const s2 = [];
  /** @type {Record<string, {label: string, version: string, archived: boolean}[]>} */
  const sessionsByDate = {};

  const eight = sections['8'];
  if (eight) {
    const rows = tableRows(lines, eight, /^\|\s*Date\s*\|/);
    if (rows) {
      /** @type {{i: number, date: string}[]} */
      const dated = [];
      for (let i = rows.first; i <= rows.last; i++) {
        const date = dateOf(lines[i]);
        if (date !== null) dated.push({ i, date });
      }
      // Keep the two newest rows (the log is chronological, so file order is session order) and
      // always keep today's row. Rows sharing a date count separately, so an older same-day row
      // can move; only the two most recent sessions are guaranteed live.
      /** @type {Set<number>} */
      const keep = new Set(dated.slice(Math.max(0, dated.length - KEEP_S8)).map((r) => r.i));
      for (const row of dated) {
        const label = sessionLabel(focusOf(lines[row.i]));
        const archived = row.date !== opts.today && !keep.has(row.i);
        if (!sessionsByDate[row.date]) sessionsByDate[row.date] = [];
        sessionsByDate[row.date].push({ label, version: versionOf(label), archived });
        if (archived) s8.push(row.i);
      }
      s8.sort((a, b) => a - b);
    }
  }

  const nine = sections['9'];
  if (nine) {
    const rows = tableRows(lines, nine, /^\|\s*Session\s*\|/);
    if (rows) {
      for (let i = rows.first; i <= rows.last; i++) {
        const session = sessionOf(lines[i]);
        if (session === null) continue;
        const stale = dayNumber(opts.today) - dayNumber(session.date) > opts.staleDays;
        if (matchesArchivedSession(session, sessionsByDate[session.date] || []) || stale) s9.push(i);
      }
    }
  }

  const two = sections['2'];
  if (two) {
    for (let i = two.start + 1; i < two.end; i++) {
      const line = lines[i];
      if (/^- \[x\]/i.test(line)) {
        s2.push(i);
        continue;
      }
      if (/^- /.test(line) || /^- \[[ /]\]/.test(line)) break; // the checked run ended
    }
  }

  return { s8, s9, s2 };
}

/**
 * Read `state-guard:` from PROMPTKIT.md, falling back to the documented defaults.
 * @param {string} root
 * @returns {{lines: number, tokens: number, off: boolean}}
 */
function readGuard(root) {
  const guard = { lines: GUARD_LINES_DEFAULT, tokens: GUARD_TOKENS_DEFAULT, off: false };
  let text = '';
  try {
    text = fs.readFileSync(path.join(root, 'PROMPTKIT.md'), 'utf8');
  } catch {
    return guard;
  }
  const m = /^state-guard:(.*)$/m.exec(text);
  if (!m) return guard;
  const body = m[1].trim();
  if (/^(off|disabled)\b/.test(body)) {
    guard.off = true;
    return guard;
  }
  const lineMatch = /\blines=(\d+)/.exec(body);
  const tokenMatch = /\btokens=(\d+)/.exec(body);
  if (lineMatch) guard.lines = Number(lineMatch[1]);
  if (tokenMatch) guard.tokens = Number(tokenMatch[1]);
  return guard;
}

/** @param {number} value @param {number} guard */
function percentOf(value, guard) {
  return guard > 0 ? Math.round((value / guard) * 1000) / 10 : 0;
}

function usage() {
  process.stdout.write(
    [
      'state-archive — flush finished docs/STATE.md rows into docs/STATE-ARCHIVE.md',
      '',
      'Usage:',
      '  node scripts/state-archive.js [--dry-run] [--today=YYYY-MM-DD] [--allow-future-today] [--root=<path>]',
      '',
      'Retention comes from `state-retention:` in PROMPTKIT.md §0: §8 keeps the two newest rows,',
      '§9 follows its archived sessions and any row older than 30 days, §2 archives a leading',
      'checked run. §1, §3, §4, §4A, §5, §6, §7 and the RELEASE-STATUS block are never touched.',
      '',
      'A --today later than the local date is a simulation: it is refused (exit 3) when it would',
      'archive the row dated the real local today, and --allow-future-today overrides that refusal.',
      '',
      'Exit 0 wrote or nothing eligible, 1 input trouble, 2 the STATE tables are missing,',
      '3 a future --today would archive the session in progress.',
      '',
    ].join('\n')
  );
}

function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    usage();
    return 0;
  }
  const dryRun = argv.includes('--dry-run');
  const allowFutureToday = argv.includes('--allow-future-today');
  const todayArg = argv.find((a) => a.startsWith('--today='));
  const rootArg = argv.find((a) => a.startsWith('--root='));
  const root = rootArg ? path.resolve(rootArg.slice('--root='.length)) : path.resolve(__dirname, '..');
  const today = todayArg ? todayArg.slice('--today='.length) : localToday();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) {
    process.stderr.write(`state-archive: --today must be YYYY-MM-DD, got '${today}'\n`);
    return 1;
  }

  const statePath = path.join(root, 'docs', 'STATE.md');
  const archivePath = path.join(root, 'docs', 'STATE-ARCHIVE.md');
  let stateText = '';
  let archiveText = '';
  try {
    stateText = fs.readFileSync(statePath, 'utf8');
    archiveText = fs.readFileSync(archivePath, 'utf8');
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    process.stderr.write(`state-archive: cannot read the STATE files: ${message}\n`);
    return 1;
  }

  const preBytes = Buffer.byteLength(stateText, 'utf8');
  const preLines = countLines(stateText);
  const preTokens = tokensFor(preBytes);

  const lines = stateText.split('\n');
  const sections = sectionBounds(lines);
  const s2 = sections['2'];
  const s8 = sections['8'];
  const s9 = sections['9'];
  const rows2 = s2 ? tableRows(lines, s2, /^\|\s*Date\s*\|/) : null;
  const rows8 = s8 ? tableRows(lines, s8, /^\|\s*Date\s*\|/) : null;
  const rows9 = s9 ? tableRows(lines, s9, /^\|\s*Session\s*\|/) : null;

  // Exit 2 is promised in the header comment and in --help. A STATE without these tables cannot be
  // flushed safely, so refuse before writing anything and name the table that is missing.
  /** @type {string[]} */
  const missing = [];
  if (!rows8) missing.push('§8 Session Continuity Log table');
  if (!rows9) missing.push('§9 Session Spend Ledger table');
  if (missing.length > 0) {
    process.stderr.write(
      `state-archive: ${missing.join(' and ')} not found in docs/STATE.md — nothing written (exit 2)\n`
    );
    return 2;
  }

  const plan = planFlush(lines, { today, staleDays: STALE_DAYS });
  const moved = [...plan.s2, ...plan.s8, ...plan.s9].sort((a, b) => a - b);

  // A future day makes the live rows look finished. Refuse when that would archive the row dated
  // the real local today (the session in progress); otherwise warn that this is a simulation.
  const realToday = localToday();
  if (today > realToday) {
    const inProgress = plan.s8.filter((i) => dateOf(lines[i]) === realToday);
    if (inProgress.length > 0 && !allowFutureToday) {
      process.stderr.write(
        `state-archive: --today=${today} is later than the local date ${realToday}, and this run would archive ` +
          `${inProgress.length} §8 row(s) dated ${realToday} — the session in progress. Nothing written (exit 3).\n` +
          "            Run without --today for the real flush, or pass --allow-future-today to simulate on a copy.\n"
      );
      return 3;
    }
    process.stderr.write(
      `state-archive: warning: --today=${today} is later than the local date ${realToday} — this is a simulation, not a real flush` +
        `${allowFutureToday ? ' (accepted by --allow-future-today)' : ''}.\n`
    );
  }

  process.stdout.write(`PRE  lines=${preLines} tokens=${preTokens} (bytes ${preBytes}) today=${today}\n`);
  if (moved.length === 0) {
    process.stdout.write('nothing eligible — every row is inside the retention boundary\n');
    return 0;
  }

  /** @type {string[]} */
  const archiveParts = [];
  // A second flush on the same day adds its blocks to that day's section instead of a duplicate heading.
  const hasTodaySection = new RegExp(`^## Archived ${today}$`, 'm').test(archiveText);
  if (!hasTodaySection) {
    archiveParts.push(`\n## Archived ${today}\n`);
    archiveParts.push(
      `Moved byte-for-byte from \`docs/STATE.md\` by \`scripts/state-archive.js\` under the ` +
        `\`state-retention:\` rule in \`PROMPTKIT.md\` (§0). Pre-flush \`docs/STATE.md\`: ` +
        `${preLines} lines / ${preTokens} tok. No row was renumbered, re-sorted or reworded.`
    );
  }

  /**
   * Emit one archived block: its heading, the table header when it has one, then the rows.
   * @param {string} heading @param {number|null} header @param {number[]} rows
   */
  const block = (heading, header, rows) => {
    if (rows.length === 0) return;
    archiveParts.push(`\n${heading}\n`);
    if (header !== null) {
      archiveParts.push(lines[header]);
      const separator = lines[header + 1] || '';
      if (/^\|\s*:?-{2,}/.test(separator)) archiveParts.push(separator);
    }
    for (const i of rows) archiveParts.push(lines[i]);
  };

  block('### Section 2 — Completed Milestones & Tasks', rows2 ? rows2.header : null, plan.s2);
  block('### Section 8 — Session Continuity Log', rows8 ? rows8.header : null, plan.s8);
  block('### Section 9 — Session Spend Ledger', rows9 ? rows9.header : null, plan.s9);

  const movedSet = new Set(moved);
  const kept = lines.filter((_line, i) => !movedSet.has(i));

  const nextState = kept.join('\n');
  const nextArchive = archiveText.replace(/\s*$/, '\n') + archiveParts.join('\n') + '\n';
  const postBytes = Buffer.byteLength(nextState, 'utf8');
  const postLines = countLines(nextState);
  const postTokens = tokensFor(postBytes);

  if (dryRun) {
    process.stdout.write(
      `plan: ${plan.s8.length} §8 row(s), ${plan.s9.length} §9 row(s), ${plan.s2.length} §2 item(s) ` +
        `would move; post would be lines=${postLines} tokens=${postTokens} (dry run, nothing written)\n`
    );
    return 0;
  }

  fs.writeFileSync(archivePath, nextArchive, 'utf8');
  fs.writeFileSync(statePath, nextState, 'utf8');

  process.stdout.write(
    `moved: ${plan.s8.length} §8 row(s), ${plan.s9.length} §9 row(s), ${plan.s2.length} §2 item(s)\n`
  );
  process.stdout.write(`POST lines=${postLines} tokens=${postTokens} (bytes ${postBytes})\n`);

  const guard = readGuard(root);
  if (guard.off) {
    process.stdout.write('state-guard: off\n');
  } else {
    const linePct = percentOf(postLines, guard.lines);
    const tokenPct = percentOf(postTokens, guard.tokens);
    const worst = Math.max(linePct, tokenPct);
    const verdict = worst > 100 ? 'STALE(bloat)' : worst >= 90 ? 'WARN(near guard)' : 'OK';
    process.stdout.write(
      `state-freshness: ${verdict} — ${postLines}/${guard.lines} lines (${linePct}%), ` +
        `${postTokens}/${guard.tokens} tok (${tokenPct}%)\n`
    );
  }
  return 0;
}

if (require.main === module) {
  process.exitCode = main();
} else {
  module.exports = { planFlush, sectionBounds, tableRows, tokensFor, dateOf, countLines, readGuard, localToday };
}
