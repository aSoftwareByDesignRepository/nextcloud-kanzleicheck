#!/usr/bin/env node
/**
 * People view contract: page lead instead of an Identities card, and
 * distinct chip variants for disabled (reversible) vs erased (terminal).
 *
 * Run: node tests/js/people-view.contract.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const src = fs.readFileSync(path.join(root, 'js', 'pages', 'staff-app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css', 'common', 'surfaces.css'), 'utf8');

let failures = 0;
function assert(cond, msg) {
	if (!cond) {
		failures += 1;
		process.stderr.write('FAIL: ' + msg + '\n');
	}
}

const start = src.indexOf('async function vPeople()');
const end = src.indexOf('const VIEWS=', start);
assert(start > 0 && end > start, 'vPeople() is present');
const fn = src.slice(start, end);

assert(
	fn.includes("chrome('people',t('People'),t('Portal sign-in identities across all clients — disable or erase on GDPR request.'))"),
	'the explanatory sentence is the page lead, not a card subtitle'
);
assert(!fn.includes("card(t('Identities')"), 'the Identities card wrapper is gone');
assert(!fn.includes('kzc-card'), 'people view does not nest a card around the list');
assert(fn.includes('kzc-filter-grid--search'), 'search sits on the page, same grid as the other lists');
assert(fn.includes('data-value="live"'), 'the working list is its own filter');
assert(fn.includes('data-value="erased"'), 'erased people are a second filter');
assert(fn.includes("t('Erased')"), 'the erased filter has its own label');
assert(fn.includes('role="radiogroup"'), 'the two filters are one radio group');
assert(fn.includes('scope='), 'the filter is sent to the server');
assert(fn.includes('&offset='), 'paging is sent to the server, not applied after the cap');
assert(fn.includes("listHead(onErased?t('Erased'):t('People'),total)"), 'the heading count is the server total, not the page length');
assert(fn.includes("t('Nobody has been erased.')"), 'an empty erased filter says so');
assert(fn.includes("t('Previous')") && fn.includes("t('Next')"), 'a long list can move to the next page');
assert(fn.includes('peoplePage(total,limit,asked,ids.length)'), 'the list uses the tested pager, not a second copy of the arithmetic');
assert(fn.includes('if(!booted){booted=true;return;}'), 'the filter group does not fetch twice on open');
assert(fn.includes('if(v===scope)return'), 'pressing the filter that is already open does not refetch');

const map = src.match(/const IDENTITY_CHIP=(\{[^}]+\})/);
assert(map, 'IDENTITY_CHIP map exists');
const chip = Function('"use strict"; return (' + map[1] + ');')();
assert(chip.disabled === 'warn', 'disabled uses the amber warn chip');
assert(chip.erased === 'danger', 'erased uses the danger chip');
assert(chip.disabled !== chip.erased, 'the two states are not the same colour');
assert(
	fn.includes('badge(chip,stateLabel(i.status))') && !fn.includes('badge(chip,t(i.status))'),
	'the chip label is translated through stateLabel, not the raw status token'
);
assert(
	src.includes("disabled:()=>t('disabled')") && src.includes("erased:()=>t('erased')"),
	'disabled and erased labels resolve through the catalog'
);

const guards = fn.split("if(!erased)").length - 1;
assert(guards === 2, 'Enable/Disable and Erase are both withheld on erased rows, got ' + guards);
assert(fn.includes("t('Export')"), 'export stays available, including for erased rows');
assert(fn.includes('seq!==PQ_SEQ||viewSeq!==VIEW_SEQ'), 'a newer search or view cannot be overwritten');
assert(fn.includes('if(!r.success)'), 'a failed load is not painted as an empty list');
assert(fn.includes('this.disabled=true'), 'status and erase buttons ignore a second click while the request is in flight');
assert(css.includes('#app-content.kzc-app .kzc-badge--warn .kzc-badge__dot'), 'warn chips colour their dot, not only the pill');
assert(css.includes('#app-content.kzc-app .kzc-badge--danger .kzc-badge__dot'), 'danger chips colour their dot, not only the pill');

if (failures) {
	process.stderr.write(failures + ' failed\n');
	process.exit(1);
}
process.stdout.write('people-view contract ok\n');
