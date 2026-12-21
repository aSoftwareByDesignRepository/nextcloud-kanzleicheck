#!/usr/bin/env node
/**
 * Mandanten / Personen switch, the live-only people query, the client-name
 * cap, and the erase dialog sequencer.
 * Run: node tests/js/staff-directory.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const srcPath = process.env.STAFF_DIRECTORY_SRC || path.join(__dirname, '..', '..', 'js', 'staff-directory.js');
const sandbox = { window: {}, globalThis: {} };
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(srcPath, 'utf8'), sandbox, { filename: 'staff-directory.js' });
const D = sandbox.KzcStaffDirectory;

let failures = 0;
function assert(cond, msg) {
	if (!cond) {
		failures += 1;
		process.stderr.write('FAIL: ' + msg + '\n');
	}
}

assert(D.tab('orgs', null, true) === 'clients', 'admins open the client list by default');
assert(D.tab('orgs', '', true) === 'clients', 'a blank tab is the client list');
assert(D.tab('orgs', 'clients', true) === 'clients', 'the clients token stays on clients');
assert(D.tab('orgs', 'people', true) === 'people', 'the people tab is the sign-in list');
assert(D.tab('orgs', ' People ', true) === 'people', 'the tab token is trimmed and case-insensitive');
assert(D.tab('people', null, true) === 'people', 'the old Personen address opens the people list');
assert(D.tab('people', 'clients', true) === 'people', 'the old address wins over a clients tab');
assert(D.tab('orgs', 'erased', true) === 'clients', 'erased is not a directory tab');
assert(D.tab('orgs', 'peopleX', true) === 'clients', 'a longer token is not the people tab');
assert(D.tab('people', 'people', false) === 'clients', 'a non-admin never gets the people list');
assert(D.tab('people', 'people', 'true') === 'clients', 'only a real boolean admin flag opens people');
assert(D.tab('orgs', 'people', undefined) === 'clients', 'a missing admin flag stays on clients');

const live = D.queryString('a b', 50);
assert(live === 'q=a%20b&scope=live&offset=50', 'the query is live, encoded, and offset as given');
assert(D.queryString(null, -4).indexOf('scope=live&offset=0') !== -1, 'a bad offset starts at zero and stays live');
assert(D.queryString('', '2e3').indexOf('offset=2000') !== -1, 'a scientific offset is a real integer, not the raw token');
assert(D.queryString('', 10001).indexOf('offset=10000') !== -1, 'the offset cap matches the server');
assert(D.queryString('', 1.5).indexOf('offset=0') !== -1, 'a fractional offset is rejected');
assert(D.queryString('', NaN).indexOf('scope=erased') === -1, 'the query never asks for erased rows');

const nine = [];
for (let i = 1; i <= 9; i++) nine.push({ id: i, name: 'Org ' + i });
nine.push({ id: 1, name: 'Org 1' });
nine.push({ id: 0, name: 'Nope' });
nine.push({ id: 3, name: '   ' });
nine.push(null);
const vis = D.visibleOrgs(nine);
assert(vis.shown.length === 8, 'only eight client names are shown');
assert(vis.shown[0].id === 1 && vis.shown[0].name === 'Org 1', 'the first valid client is kept, trimmed');
assert(vis.shown[7].id === 8, 'the eighth valid client is the last one shown');
assert(vis.extra === 1, 'the ninth valid client is counted, not shown');
assert(D.visibleOrgs(null).shown.length === 0 && D.visibleOrgs(null).extra === 0, 'a missing org list is empty');
assert(D.visibleOrgs([{ id: '4', name: 'String id' }]).shown.length === 0, 'a string id is not a client link id');

let state = { phase: 'open' };
state = D.reduce(state, 'download');
assert(state.phase === 'exporting' && state.eraseAfter === false, 'download starts an export and does not queue erase');
state = D.reduce(state, 'download');
assert(state.phase === 'exporting', 'a second download does not restart the export');
state = D.reduce(state, 'confirm');
assert(state.phase === 'exporting' && state.eraseAfter === true, 'erase during a download waits for the file');
state = D.reduce(state, 'export-fail');
assert(state.phase === 'open' && state.eraseAfter !== true, 'a failed download does not delete');
state = D.reduce(state, 'confirm');
assert(state.phase === 'erasing', 'erase with no download starts the delete');
var erasing = state;
state = D.reduce(state, 'confirm');
assert(state === erasing, 'a second confirm does not start another delete');
state = D.reduce(state, 'cancel');
assert(state.phase === 'erasing', 'cancel during the delete is ignored');
state = D.reduce(state, 'erase-fail');
assert(state.phase === 'open', 'a failed delete returns to the dialog');
state = D.reduce(state, 'erase-ok');
assert(state.phase === 'open', 'erase-ok outside the delete does not finish it');

state = { phase: 'open' };
state = D.reduce(state, 'download');
state = D.reduce(state, 'confirm');
state = D.reduce(state, 'export-ok');
assert(state.phase === 'erasing', 'a successful download then runs the queued delete');
state = D.reduce(state, 'erase-ok');
assert(state.phase === 'done', 'a successful delete finishes');
assert(D.reduce(state, 'cancel').phase === 'done', 'a finished dialog ignores later cancel');

state = { phase: 'exporting', eraseAfter: true };
state = D.reduce(state, 'cancel');
assert(state.phase === 'closed', 'cancel during the download drops the queued delete');
assert(D.reduce({ phase: 'open' }, 'export-ok').phase === 'open', 'a late export success does not delete');
assert(D.reduce({ phase: 'open' }, 'cancel').phase === 'closed', 'cancel closes a dialog that has not started deleting');
assert(D.reduce(null, 'confirm').phase === 'closed', 'a missing dialog does not erase');

if (failures) {
	process.stderr.write(failures + ' failed\n');
	process.exit(1);
}
process.stdout.write('staff-directory ok\n');
