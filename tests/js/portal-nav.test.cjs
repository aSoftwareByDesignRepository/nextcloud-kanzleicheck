#!/usr/bin/env node
/**
 * Behaviour of js/portal-nav.js. Run: node tests/js/portal-nav.test.cjs
 * PORTAL_NAV_SRC overrides the file (mutation runner).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const srcPath = process.env.PORTAL_NAV_SRC || path.join(__dirname, '..', '..', 'js', 'portal-nav.js');
const sandbox = { window: {}, globalThis: {} };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(srcPath, 'utf8'), sandbox);
const { resolveView, nextNavState, todoActions, todoSection, todoGroup, todoRowModel, safeMailto, safeHttpUrl } = sandbox.KzcPortalNav;

const ALLOW = ['start', 'chat', 'docs', 'tasks', 'settings'];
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

eq(resolveView('tasks', ALLOW, true, false), 'tasks', 'tasks stays tasks when an org is chosen');
eq(resolveView('settings', ALLOW, true, false), 'settings', 'settings stays settings');
eq(resolveView('more', ALLOW, true, false), 'start', 'retired more opens Home');
eq(resolveView('nope', ALLOW, true, false), 'start', 'unknown section opens Home');
eq(resolveView('', ALLOW, true, false), 'start', 'empty section opens Home');
eq(resolveView('tasks', null, true, false), 'start', 'missing allow-list opens Home');
eq(resolveView('tasks', [], true, false), 'start', 'empty allow-list opens Home');
eq(resolveView('tasks', ALLOW, false, true), 'pick', 'multi-org without a choice opens the picker');
eq(resolveView('settings', ALLOW, false, true), 'pick', 'settings is not reachable before an org is chosen');
eq(resolveView('pick', ALLOW, false, true), 'pick', 'picker request stays on the picker');
eq(resolveView('pick', ALLOW, true, false), 'pick', 'switch organisation still opens the picker');
eq(resolveView('start', ALLOW, true, true), 'start', 'home with an org stays home even if several orgs exist');
eq(resolveView('chat', ALLOW, false, false), 'chat', 'single-org session may open chat');

const phone = { open: false, desktop: false };
eq(nextNavState(phone, { type: 'toggle' }), { open: true, desktop: false, inert: false, focus: 'nav' }, 'menu opens on a phone and focus enters it');
eq(nextNavState({ open: true, desktop: false }, { type: 'toggle' }), { open: false, desktop: false, inert: true, focus: 'toggle' }, 'second press closes and returns focus to Menu');
eq(nextNavState({ open: false, desktop: true }, { type: 'toggle' }), { open: false, desktop: true, inert: false, focus: 'keep' }, 'desktop toggle does not open a drawer');
eq(nextNavState({ open: true, desktop: false }, { type: 'close' }), { open: false, desktop: false, inert: true, focus: 'keep' }, 'choosing a section closes without stealing focus');
eq(nextNavState({ open: true, desktop: false }, { type: 'escape' }), { open: false, desktop: false, inert: true, focus: 'toggle' }, 'escape closes the open phone menu');
eq(nextNavState({ open: false, desktop: false }, { type: 'escape' }), { open: false, desktop: false, inert: true, focus: 'keep' }, 'escape on a closed menu does nothing');
eq(nextNavState({ open: true, desktop: true }, { type: 'escape' }), { open: true, desktop: true, inert: false, focus: 'keep' }, 'escape does not dismiss the desktop sidebar');
eq(nextNavState({ open: true, desktop: false }, { type: 'outside' }), { open: false, desktop: false, inert: true, focus: 'toggle' }, 'a click outside closes the phone menu');
eq(nextNavState({ open: true, desktop: false }, { type: 'viewport', desktop: true }), { open: false, desktop: true, inert: false, focus: 'keep' }, 'widening the window closes the drawer and leaves the sidebar usable');
eq(nextNavState({ open: false, desktop: true }, { type: 'viewport', desktop: false }), { open: false, desktop: false, inert: true, focus: 'keep' }, 'narrowing the window makes the closed menu inert');
eq(nextNavState(phone, { type: 'nope' }), { open: false, desktop: false, inert: true, focus: 'keep' }, 'unknown action leaves the menu closed and inert');

eq(todoActions({ kind: 'request', itemId: 6, itemKind: 'upload' }), ['upload'], 'an upload item offers Upload and not Confirm only');
eq(todoActions({ kind: 'request', itemId: 3, itemKind: 'confirm' }), ['confirm'], 'a confirmation item offers Confirm only');
eq(todoActions({ kind: 'request', itemId: 6 }), ['upload'], 'a missing item kind is treated as an upload');
eq(todoActions({ kind: 'request', itemKind: 'confirm' }), [], 'a confirmation without an item id offers nothing');
eq(todoActions({ kind: 'request', itemId: 8, itemKind: 'form', formId: 4 }), ['open'], 'a form item opens the form');
eq(todoActions({ kind: 'approval', id: 2 }), ['approve', 'reject'], 'an approval offers approve and reject');
eq(todoActions({ kind: 'form', id: 9 }), ['open'], 'a form to-do opens the form');
eq(todoActions(null), [], 'a missing to-do offers nothing');
eq(todoActions({ kind: 'nope', itemId: 1 }), [], 'an unknown kind offers nothing');
eq(todoActions({ kind: 'request', itemId: 6, itemKind: 'upload', state: 'delivered' }), ['replace'], 'a delivered upload item offers Replace');
eq(todoActions({ kind: 'request', itemId: 3, itemKind: 'confirm', state: 'delivered' }), [], 'a delivered confirmation offers nothing — re-confirming would restamp silently');
eq(todoActions({ kind: 'request', itemId: 8, itemKind: 'form', formId: 4, state: 'delivered' }), [], 'a delivered form item offers nothing');
eq(todoActions({ kind: 'request', itemId: 6, itemKind: 'upload', state: 'rejected' }), ['upload'], 'a rejected item offers Upload again');
eq(todoActions({ kind: 'request', itemId: 6, itemKind: 'upload', state: 'open' }), ['upload'], 'an open upload item still offers Upload');
eq(todoActions({ kind: 'request', itemId: 6, itemKind: 'upload' }), ['upload'], 'a missing state stays an open upload');

eq(todoSection({ kind: 'request', itemId: 1, state: 'delivered' }), 'waiting', 'a delivered request item waits for review');
eq(todoSection({ kind: 'request', itemId: 1, state: 'open' }), 'todo', 'an open item stays a to-do');
eq(todoSection({ kind: 'request', itemId: 1 }), 'todo', 'a missing state stays a to-do');
eq(todoSection({ kind: 'approval', id: 2 }), 'todo', 'an approval stays a to-do');
eq(todoSection({ kind: 'form', id: 9, state: 'submitted' }), 'waiting', 'a submitted form waits for review');
eq(todoSection({ kind: 'form', id: 9, state: 'open' }), 'todo', 'an open form stays a to-do');
eq(todoSection(null), 'todo', 'a missing row stays a to-do');

eq(todoGroup({ kind: 'request', id: 5, requestTitle: 'Belege November' }), { id: 'req:5', label: 'Belege November' }, 'a request item groups under its request title');
eq(todoGroup({ kind: 'request', id: 6, requestTitle: 'Belege November' }).id, 'req:6', 'identical titles still group by request id');
eq(todoGroup({ kind: 'request', id: 7 }), { id: 'req:7', label: '' }, 'a missing request title is empty text');
eq(todoGroup({ kind: 'approval', id: 2 }), { id: 'approvals', label: 'Approvals' }, 'approvals group together');
eq(todoGroup({ kind: 'form', id: 9 }), { id: 'forms', label: 'Forms' }, 'forms group together');
eq(todoGroup(null), { id: 'other', label: '' }, 'a missing row falls into the other group');

eq(todoRowModel({
	kind: 'request',
	itemId: 6,
	itemKind: 'upload',
	title: 'Inventurliste',
	hint: 'Scan of the list',
	rejectReason: 'illegible',
	deadline: '2026-12-31',
	overdue: true,
}), {
	title: 'Inventurliste',
	hint: 'Scan of the list',
	reject: 'illegible',
	due: '2026-12-31',
	overdue: true,
	state: '',
	deliveredAt: '',
	reviewedAt: '',
	deliveredFiles: [],
	note: '',
	actions: ['upload'],
}, 'a row keeps title, hint, reject reason and due date as text');
eq(todoRowModel({
	kind: 'request', itemId: 3, itemKind: 'confirm', title: 'Ok', overdue: 'yes', hint: '', deadline: '',
}).overdue, false, 'only boolean true is overdue');
eq(todoRowModel({ title: null, kind: 'request', itemId: 1, itemKind: 'upload' }).title, '', 'a null title is empty text');
eq(todoRowModel(null), {
	title: '', hint: '', reject: '', due: '', overdue: false,
	state: '', deliveredAt: '', reviewedAt: '', deliveredFiles: [],
	note: '', actions: [],
}, 'a missing to-do is an empty row');
eq(todoRowModel({
	kind: 'request', itemId: 6, itemKind: 'upload', title: 'Liste',
	state: 'delivered', deliveredAt: '2026-12-08', deliveredFiles: ['scan.pdf', 'b.pdf'],
	note: 'please send legibly', reviewedAt: '2026-12-01',
}), {
	title: 'Liste', hint: '', reject: '', due: '', overdue: false,
	state: 'delivered', deliveredAt: '2026-12-08', reviewedAt: '2026-12-01',
	deliveredFiles: ['scan.pdf', 'b.pdf'], note: 'please send legibly',
	actions: ['replace'],
}, 'a delivered row keeps state, dates and file names as text');
eq(todoRowModel({ kind: 'request', itemId: 1, itemKind: 'upload', deliveredFiles: 'oops' }).deliveredFiles, [], 'a non-array file list is empty');

eq(safeMailto('a@b.co'), 'mailto:a@b.co', 'a real email becomes a mailto link');
eq(safeMailto('javascript:alert(1)'), '', 'a script address is not a mailto link');
eq(safeMailto({ toString() { return 'a@b.co'; } }), '', 'an object is not an email');
eq(safeMailto(null), '', 'a missing email is not a link');
eq(safeHttpUrl('https://book.example/x'), 'https://book.example/x', 'https booking links are kept');
eq(safeHttpUrl('http://book.example/x'), 'http://book.example/x', 'http booking links are kept');
eq(safeHttpUrl('javascript:alert(1)'), '', 'a script address is not a booking link');
eq(safeHttpUrl('//book.example/x'), '', 'a protocol-relative address is not a booking link');
eq(safeHttpUrl({ toString() { return 'https://book.example/x'; } }), '', 'an object is not a booking link');

if (failures) {
	process.stderr.write(failures + ' failed\n');
	process.exit(1);
}
process.stdout.write('portal-nav: ok\n');
