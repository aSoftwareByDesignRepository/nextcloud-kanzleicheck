#!/usr/bin/env node
/**
 * Behaviour of js/board-filter.js, plus the wiring the board and the
 * combobox kernel must keep. Run: node tests/js/board-filter.test.cjs
 * BOARD_FILTER_SRC overrides the decision file (mutation runner).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..', '..');
const srcPath = process.env.BOARD_FILTER_SRC || path.join(root, 'js', 'board-filter.js');
const sandbox = { window: {}, globalThis: {} };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(srcPath, 'utf8'), sandbox);
const { boardRebuildFocus, pickerListMayOpen, swallowDragClick, boardPaintFocus } = sandbox.KzcBoardFilter;

let failures = 0;
function assert(cond, msg) {
	if (!cond) {
		failures += 1;
		process.stderr.write('FAIL: ' + msg + '\n');
	}
}
function eq(actual, expected, msg) {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	assert(ok, msg + ' — got ' + JSON.stringify(actual));
}

eq(boardRebuildFocus('filter'), { restoreFilter: true, parkFocus: false }, 'a filter edit hands focus back to the control');
eq(boardRebuildFocus('move'), { restoreFilter: false, parkFocus: true }, 'a lane change must not focus the client field');
eq(boardRebuildFocus('visibility'), { restoreFilter: false, parkFocus: true }, 'a visibility toggle parks focus');
eq(boardRebuildFocus('create'), { restoreFilter: false, parkFocus: true }, 'creating a task parks focus');
eq(boardRebuildFocus('other'), { restoreFilter: false, parkFocus: true }, 'saving a task parks focus');
eq(boardRebuildFocus(undefined), { restoreFilter: false, parkFocus: true }, 'opening the board does not target the client field');
eq(boardRebuildFocus(''), { restoreFilter: false, parkFocus: true }, 'a blank reason parks focus');

const open = { connected: true, activeIsInput: true, activeInList: false, suppressed: false };
assert(pickerListMayOpen(null) === false, 'a missing state stays closed');
assert(pickerListMayOpen({ connected: false, activeIsInput: true, activeInList: false, suppressed: false }) === false, 'a detached field stays closed');
assert(pickerListMayOpen({ connected: true, activeIsInput: true, activeInList: false, suppressed: true }) === false, 'a suppressed focus stays closed');
assert(pickerListMayOpen(open) === true, 'a focused field may open');
assert(pickerListMayOpen({ connected: true, activeIsInput: false, activeInList: true, suppressed: false }) === true, 'focus inside the list keeps it open');
assert(pickerListMayOpen({ connected: true, activeIsInput: false, activeInList: false, suppressed: false }) === false, 'focus elsewhere stays closed');
assert(pickerListMayOpen({ connected: true, activeIsInput: false, activeInList: true, suppressed: true }) === false, 'a suppressed list focus stays closed');

assert(swallowDragClick(true) === true, 'the click after a drag is swallowed');
assert(swallowDragClick(false) === false, 'a click that is not armed is real');
assert(swallowDragClick(undefined) === false, 'an unarmed click is real');

const keep = { restoreFilter: true, parkFocus: false };
const drop = { restoreFilter: false, parkFocus: true };
eq(boardPaintFocus(keep, 'kzc-bf-orgId', '12', true), { park: false, focusId: 'kzc-bf-orgId' }, 'committing a client may return to that field');
eq(boardPaintFocus(keep, 'kzc-bf-orgId', '12', false), { park: true, focusId: null }, 'clearing does not return to the client field');
eq(boardPaintFocus(keep, 'kzc-bf-orgId', '', true), { park: true, focusId: null }, 'an armed clear with no client stays away from the field');
eq(boardPaintFocus(keep, 'kzc-bf-due', '', false), { park: false, focusId: 'kzc-bf-due' }, 'a select edit returns to that select');
eq(boardPaintFocus(keep, null, '', false), { park: true, focusId: null }, 'a clear with nothing to restore parks focus');
eq(boardPaintFocus(drop, 'kzc-bf-orgId', '12', true), { park: true, focusId: null }, 'a lane change ignores a leftover client focus');
eq(boardPaintFocus(null, 'kzc-bf-due', '', false), { park: true, focusId: null }, 'a missing plan parks focus');

const staff = fs.readFileSync(path.join(root, 'js', 'pages', 'staff-app.js'), 'utf8');
const kernel = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
const registrar = fs.readFileSync(path.join(root, 'lib', 'Support', 'AssetRegistrar.php'), 'utf8');
assert((staff.match(/filterActionsEl\(\{submit:false,iconClear:true\}\)/g) || []).length === 2, 'board and requests clear with an icon and no Apply');
assert(!staff.includes('filterActionsEl()'), 'no filter panel still ships Apply and a text clear');
assert((staff.match(/\{head:false\}/g) || []).length === 2, 'board and requests have no grey heading');
assert(staff.includes('kzc-filter-panel--requests'), 'the requests panel uses the three-field row');
assert(staff.includes("vBoard(true,'filter')"), 'filter edits opt in to focus restore');
assert(staff.includes("vBoard(true,'move')"), 'a lane change opts out of filter focus');
assert(staff.includes("vBoard(true,'visibility')"), 'a visibility toggle opts out of filter focus');
assert(staff.includes("vBoard(true,'create')"), 'creating a task opts out of filter focus');
assert(staff.includes("vBoard(true,'other')"), 'saving a task opts out of filter focus');
assert(staff.includes('BOARD_REFOCUS_COMBO'), 'a clear can disarm the client refocus');
assert(staff.includes('kzc-filter-panel--board'), 'the board panel is the one that grows');
assert(staff.includes('boardPaintFocus'), 'the paint asks where focus may land');
assert(kernel.includes('pickerListMayOpen'), 'the combobox asks before opening a late list');
assert(kernel.includes('KzcBoardFilter'), 'the combobox uses the shared predicate');
assert(kernel.includes("if (!form.isConnected) return;"), 'a detached filter form cannot put its values back');
assert(kernel.includes('input[role="combobox"]'), 'Clear all clears a combobox whose id reset() would restore');
const boardScript = registrar.indexOf("board-filter");
const kernelScript = registrar.indexOf("$scripts[] = 'app'");
assert(boardScript > 0 && kernelScript > boardScript, 'board-filter.js loads before the combobox kernel');

if (failures) {
	process.stderr.write(failures + ' failed\n');
	process.exit(1);
}
process.stdout.write('board-filter: ok\n');
