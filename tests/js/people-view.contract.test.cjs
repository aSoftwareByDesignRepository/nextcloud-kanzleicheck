#!/usr/bin/env node
/**
 * Personen lives on the Mandanten page. There is no Gelöscht pill.
 * The list asks the server for the live scope only.
 *
 * Run: node tests/js/people-view.contract.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const src = fs.readFileSync(path.join(root, 'js', 'pages', 'staff-app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css', 'common', 'surfaces.css'), 'utf8');
const page = fs.readFileSync(path.join(root, 'lib', 'Controller', 'PageController.php'), 'utf8');

let failures = 0;
function assert(cond, msg) {
	if (!cond) {
		failures += 1;
		process.stderr.write('FAIL: ' + msg + '\n');
	}
}

const start = src.indexOf('async function vPeople()');
const end = src.indexOf('function openGlobalSearch(', start);
assert(start > 0 && end > start, 'vPeople() is present');
const fn = src.slice(start, end);
const dirStart = src.indexOf('function mountDirectorySwitch(');
const dirEnd = src.indexOf('async function vOrgs(', dirStart);
assert(dirStart > 0 && dirEnd > dirStart, 'the directory switch is present');
const dir = src.slice(dirStart, dirEnd);

assert(
	fn.includes("chrome('orgs',t('Clients'),t('Portal sign-in identities across all clients — disable or erase on GDPR request.'))"),
	'Personen uses the Mandanten header and keeps the explanatory lead'
);
assert(!fn.includes("chrome('people'"), 'Personen is not its own page chrome');
assert(!fn.includes("card(t('Identities')"), 'the Identities card wrapper is gone');
assert(!fn.includes('kzc-card'), 'people view does not nest a card around the list');
assert(fn.includes('kzc-filter-grid--search'), 'search sits on the page, same grid as the other lists');
assert(!fn.includes('data-value="erased"'), 'there is no Gelöscht pill');
assert(!fn.includes("t('Erased')"), 'the erased label is not a list control');
assert(!fn.includes('scope=erased'), 'the view never requests the tombstone scope');
assert(fn.includes('KzcStaffDirectory.queryString'), 'the query is built by the tested module, not by hand');
assert(fn.includes('peoplePage(total,limit,asked,ids.length)'), 'the list uses the tested pager');
assert(fn.includes("listHead(t('People'),total)"), 'the heading count is the server total');
assert(fn.includes("t('Previous')") && fn.includes("t('Next')"), 'a long list can move to the next page');
assert(fn.includes("t('No client')"), 'a login with no client says so');
assert(fn.includes('visibleOrgs'), 'client names come from the tested cap');
assert(fn.includes('erasePersonDialog'), 'erase goes through the download dialog');
assert(fn.includes("variant:'secondary',action:'identity-toggle'"), 'activate and deactivate use the secondary button');
assert(fn.includes("variant:'secondary',action:'export'"), 'export uses the secondary button');
assert(fn.includes("ok(turningOn?t('Activated.'):t('Deactivated.'))"), 'activate and deactivate notify');
assert(fn.includes("ok(t('Deleted.'))"), 'delete notifies');
assert(src.includes("variant:'secondary',action:'identity-download'"), 'the erase dialog download is a secondary button');
assert(src.includes("cancelBtn.classList.add('kzc-btn--secondary')"), 'the erase dialog cancel is a secondary button');
assert(src.includes("confirmBtn.classList.add('kzc-btn--danger')"), 'the erase dialog confirm stays danger');
assert(!fn.includes('confirmDlg(t(\'Erase person\''), 'erase is not the old confirm-only dialog');

assert(dir.includes("t('Clients')") && dir.includes("t('People')"), 'the switch names both lists');
assert(dir.includes("data-value=\"'+v+'\"") || dir.includes('pillEl(v,l,v===tab)'), 'the switch uses the shared pill');
assert(dir.includes('history.pushState'), 'choosing the other list is a history entry, so Back returns');
assert(dir.includes("ME_ADMIN!==true"), 'colleagues who are not app admins do not get the switch');

const map = src.match(/const IDENTITY_CHIP=(\{[^}]+\})/);
assert(map, 'IDENTITY_CHIP map exists');
const chip = Function('"use strict"; return (' + map[1] + ');')();
assert(chip.disabled === 'warn', 'disabled uses the amber warn chip');
assert(chip.erased === 'danger', 'a stray erased row still uses the danger chip');
assert(
	fn.includes('badge(chip,stateLabel(i.status))') && !fn.includes('badge(chip,t(i.status))'),
	'the chip label is translated through stateLabel, not the raw status token'
);

const guards = fn.split("if(!erased)").length - 1;
assert(guards === 2, 'Enable/Disable and Erase are both withheld on erased rows, got ' + guards);
assert(fn.includes("t('Export')"), 'export stays on the row');
assert(fn.includes('seq!==PQ_SEQ||viewSeq!==VIEW_SEQ'), 'a newer search or view cannot be overwritten');
assert(fn.includes('if(!r.success)'), 'a failed load is not painted as an empty list');
assert(fn.includes('this.disabled=true'), 'status, export and erase ignore a second click while the request is in flight');
assert(css.includes('#app-content.kzc-app .kzc-badge--warn .kzc-badge__dot'), 'warn chips colour their dot, not only the pill');
assert(css.includes('#app-content.kzc-app .kzc-badge--danger .kzc-badge__dot'), 'danger chips colour their dot, not only the pill');
assert(page.includes("'?view=orgs&tab=people'"), 'the old Personen address redirects onto the pill');
assert(!/private const VIEWS = \[[^\]]*'people'/.test(page), 'people is not a sidebar view');

if (failures) {
	process.stderr.write(failures + ' failed\n');
	process.exit(1);
}
process.stdout.write('people-view contract ok\n');
