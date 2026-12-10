#!/usr/bin/env node
/**
 * peoplePage() decides when Previous/Next exist and where an empty
 * overshot page jumps back to. Run: node tests/js/people-page.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'pages', 'staff-app.js'), 'utf8');
const start = src.indexOf('function peoplePage(');
const end = src.indexOf('\n}', start);
if (start < 0 || end < 0) {
	process.stderr.write('FAIL: peoplePage() missing\n');
	process.exit(1);
}
const peoplePage = new Function(src.slice(start, end + 2) + '\nreturn peoplePage;')();

let failures = 0;
function assert(cond, msg) {
	if (!cond) {
		failures += 1;
		process.stderr.write('FAIL: ' + msg + '\n');
	}
}

const short = peoplePage(13, 50, 0, 13);
assert(short.show === false, 'a page that fits does not offer a pager');
assert(short.clamp === 0, 'the first page never clamps');

const first = peoplePage(51, 50, 0, 50);
assert(first.show === true && first.page === 1 && first.pages === 2, '51 people is page 1 of 2');
assert(first.prevOff === true && first.nextOff === false, 'page 1 can only go forward');
assert(first.forward === 50 && first.back === 0, 'forward steps by the server page size');

const last = peoplePage(51, 50, 50, 1);
assert(last.page === 2 && last.prevOff === false && last.nextOff === true, 'the last partial page stops');
assert(last.back === 0, 'previous from the last page returns to the start');

const exact = peoplePage(100, 50, 50, 50);
assert(exact.nextOff === true && exact.page === 2 && exact.pages === 2, 'a full last page is still the last page');

const mid = peoplePage(120, 50, 50, 50);
assert(mid.nextOff === false && mid.forward === 100 && mid.page === 2 && mid.pages === 3, 'a middle page can go either way');

const overshot = peoplePage(51, 50, 100, 0);
assert(overshot.clamp === 50, 'an empty page past the end jumps to the last real page');
assert(overshot.clamp !== 100, 'the jump is not a no-op');

const alreadyThere = peoplePage(51, 50, 50, 0);
assert(alreadyThere.clamp === 50, 'clamping the last page onto itself does not loop');

const empty = peoplePage(0, 50, 0, 0);
assert(empty.show === false && empty.clamp === 0, 'an empty filter stays on page 1');

const fallback = peoplePage(10, 0, 0, 10);
assert(fallback.show === false, 'a missing limit falls back to 50 and still hides the pager');

if (failures) {
	process.stderr.write(failures + ' failed\n');
	process.exit(1);
}
process.stdout.write('people-page ok\n');
