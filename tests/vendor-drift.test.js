'use strict';
/**
 * scripts/validate-release-manifest.sh is a copy of the kit's validator because
 * .promptkit/ is gitignored and a CI checkout needs a runnable copy. A copy
 * drifts: a kit upgrade rewrites .promptkit/ and CI keeps enforcing the old
 * rules without saying so.
 *
 * This fails the suite until the copy is refreshed. It skips where the kit is
 * not installed (a CI checkout), because there is nothing to compare there.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const VENDORED = path.join(ROOT, 'scripts', 'validate-release-manifest.sh');
const KIT = path.join(ROOT, '.promptkit', 'scripts', 'validate-release-manifest.sh');

// Compare content, not working-tree line endings: git stores both copies with LF, while a Windows
// checkout with core.autocrlf converts one copy and not the other.
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex');

test('the vendored release validator matches the installed kit copy', (t) => {
  if (!fs.existsSync(KIT)) return t.skip('no .promptkit install in this checkout');
  assert.equal(
    sha256(VENDORED),
    sha256(KIT),
    'scripts/validate-release-manifest.sh drifted from the kit; re-copy it with: ' +
      'cp .promptkit/scripts/validate-release-manifest.sh scripts/validate-release-manifest.sh'
  );
});
