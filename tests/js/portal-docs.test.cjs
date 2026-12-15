#!/usr/bin/env node
/**
 * Behaviour of js/portal-docs.js. Run: node tests/js/portal-docs.test.cjs
 * PORTAL_DOCS_SRC overrides the file (mutation runner).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const srcPath = process.env.PORTAL_DOCS_SRC || path.join(__dirname, '..', '..', 'js', 'portal-docs.js');
const sandbox = { window: {}, globalThis: {} };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(srcPath, 'utf8'), sandbox);
const { uploadState, fmtSize, uploadByline, uploadRowModel, PAGE_SIZE, nextPageCount, pageSlice, crumbs } = sandbox.KzcPortalDocs;

const t = (s) => s;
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

/* ── uploadState: known enum → variant + localized label ── */
eq(uploadState('neu'), { variant: 'info', label: 'Received' }, 'neu is the info Received badge');
eq(uploadState('eingesehen'), { variant: 'success', label: 'Viewed by the office' }, 'eingesehen is the success badge');
eq(uploadState('abgelegt'), { variant: '', label: 'Filed' }, 'abgelegt is the neutral Filed badge');
/* Unknown future states: neutral badge, raw text — never a crash, never ''. */
eq(uploadState('archiviert'), { variant: '', label: 'archiviert' }, 'unknown state keeps its raw label');
eq(uploadState(''), { variant: '', label: '?' }, 'empty state falls back to ?');
eq(uploadState(null), { variant: '', label: '?' }, 'null state falls back to ?');
eq(uploadState(undefined), { variant: '', label: '?' }, 'missing state falls back to ?');
eq(uploadState(42), { variant: '', label: '?' }, 'numeric state falls back to ?');

/* ── fmtSize: never NaN/negative, KB ceiling, MB above 1MiB ── */
eq(fmtSize(0), '0 B', 'zero bytes');
eq(fmtSize(512), '512 B', 'sub-KB stays bytes');
eq(fmtSize(512.4), '513 B', 'fractional bytes round up, never down');
eq(fmtSize(1023), '1023 B', 'last full byte under a KB');
eq(fmtSize(1024), '1 KB', 'exact KB boundary');
eq(fmtSize(1500), '2 KB', 'sub-KB rounds up like the old ceil');
eq(fmtSize(1048575), '1024 KB', 'last byte under a MiB stays KB');
eq(fmtSize(1048576), '1.0 MB', 'exact MiB boundary');
eq(fmtSize(2621440), '2.5 MB', 'fractional MB keeps one decimal');
eq(fmtSize(104857600), '100 MB', 'the 100MB cap renders round, not 102400 KB');
eq(fmtSize('2048'), '2 KB', 'numeric strings coerce');
eq(fmtSize(-5), '0 B', 'negative clamps to zero');
eq(fmtSize(NaN), '0 B', 'NaN clamps to zero');
eq(fmtSize(undefined), '0 B', 'undefined clamps to zero');
eq(fmtSize(Infinity), '0 B', 'Infinity clamps to zero');
eq(fmtSize('bogus'), '0 B', 'non-numeric clamps to zero');

/* ── uploadByline: own uploads say "You" via t(), others keep the name ── */
eq(uploadByline({ mine: true, by: 'Jonas Hansen' }, t), 'You', 'own upload renders You');
eq(uploadByline({ mine: true, by: 'Jonas Hansen' }, () => 'Du'), 'Du', 'own upload goes through t()');
eq(uploadByline({ mine: false, by: 'e-mail intake' }, t), 'e-mail intake', 'intake actor keeps its resolved name');
eq(uploadByline({ by: 'Upload-Link: QR poster' }, t), 'Upload-Link: QR poster', 'missing mine flag keeps the name');
eq(uploadByline({ mine: false }, t), '', 'missing by collapses to empty');
eq(uploadByline({ mine: false, by: 42 }, t), '', 'non-string by collapses to empty');
eq(uploadByline(null, t), '', 'null upload collapses to empty');
eq(uploadByline({}, t), '', 'empty upload collapses to empty');

/* ── uploadRowModel: meta segments join with · and drop empties ── */
const row = uploadRowModel(
	{ fileName: 'scan.pdf', size: 2048, state: 'neu', mine: true, by: 'Jonas Hansen' },
	{ t, when: '08.12.2026, 14:03' }
);
eq(row.name, 'scan.pdf', 'row keeps the file name');
eq(row.meta, '2 KB · 08.12.2026, 14:03 · You', 'meta joins size · when · by');
eq(row.stateVariant, 'info', 'row carries the badge variant');
eq(row.stateLabel, 'Received', 'row carries the localized badge label');

const foreign = uploadRowModel(
	{ fileName: 'brief.pdf', size: 1500, state: 'eingesehen', mine: false, by: 'e-mail intake' },
	{ t, when: '09.12.2026, 09:41' }
);
eq(foreign.meta, '2 KB · 09.12.2026, 09:41 · e-mail intake', 'foreign upload keeps the resolved name');

const noWhen = uploadRowModel(
	{ fileName: 'x.pdf', size: 512, state: 'abgelegt', mine: false, by: '' },
	{ t, when: '' }
);
eq(noWhen.meta, '512 B', 'empty segments never leave dangling separators');

const noBy = uploadRowModel(
	{ fileName: 'x.pdf', size: 512, state: 'abgelegt', mine: false },
	{ t, when: 'today' }
);
eq(noBy.meta, '512 B · today', 'missing by drops only its segment');

const odd = uploadRowModel(null, { t, when: '' });
eq(odd.name, '', 'null upload renders an empty name');
eq(odd.meta, '0 B', 'null upload still yields a size segment');

const noName = uploadRowModel({ size: 0, state: 'neu' }, { t, when: '' });
eq(noName.name, '', 'missing file name renders empty, never undefined');

/* ── pager: nextPageCount bounds the next reveal, never negative ── */
eq(PAGE_SIZE, 10, 'page size stays 10');
eq(nextPageCount(45, 20), 10, 'next reveal is a full page when more remain');
eq(nextPageCount(45, 40), 5, 'last reveal is only the remainder');
eq(nextPageCount(20, 20), 0, 'fully shown → no button');
eq(nextPageCount(11, 11), 0, 'short list → no button');
eq(nextPageCount(0, 0), 0, 'empty list → no button');
eq(nextPageCount(15, 20), 0, 'shown beyond total never goes negative');
eq(nextPageCount(NaN, 5), 0, 'NaN total → no button');
eq(nextPageCount(45, NaN), 0, 'NaN shown → no button');
eq(nextPageCount('45', '20'), 10, 'string counts coerce');
eq(nextPageCount(undefined, undefined), 0, 'missing counts → no button');
eq(nextPageCount(44.4, 40.9), 4, 'fractional counts floor to whole rows');

/* ── pager: pageSlice returns [shown, shown+PAGE) for in-memory lists ── */
const many = Array.from({ length: 45 }, (_, i) => 'f' + i);
eq(pageSlice(many, 0).length, 10, 'first slice is a full page');
eq(pageSlice(many, 0)[0], 'f0', 'first slice starts at the head');
eq(pageSlice(many, 20).length, 10, 'second slice is a full page');
eq(pageSlice(many, 20)[0], 'f20', 'second slice resumes where the first ended');
eq(pageSlice(many, 40).length, 5, 'last slice is only the remainder');
eq(pageSlice(many, 40)[0], 'f40', 'last slice resumes at the right offset');
eq(pageSlice(many, 45).length, 0, 'past the end → empty');
eq(pageSlice(many, 60).length, 0, 'far past the end → empty, no throw');
eq(pageSlice(many, -5).length, 10, 'negative offset clamps to the head');
eq(pageSlice(null, 0).length, 0, 'null list → empty');
eq(pageSlice(undefined, 10).length, 0, 'missing list → empty');
eq(pageSlice('bogus', 0).length, 0, 'non-array → empty');

/* ── crumbs: breadcrumb trail for a drill-down path ── */
eq(crumbs(''), [], 'root listing has no crumbs');
eq(crumbs('Ablage'), [{ name: 'Ablage', path: 'Ablage' }], 'one level is a single crumb');
eq(
	crumbs('Ablage/2026'),
	[{ name: 'Ablage', path: 'Ablage' }, { name: '2026', path: 'Ablage/2026' }],
	'each ancestor keeps a drill-back path'
);
eq(crumbs('a//b'), [], 'empty segment junk degrades to root, no crash');
eq(crumbs(null), [], 'null path is the root');
eq(crumbs(undefined), [], 'missing path is the root');
eq(crumbs(42), [], 'non-string path is the root');

if (failures > 0) {
	process.stderr.write(failures + ' failure(s)\n');
	process.exit(1);
}
process.stdout.write('portal-docs: all tests passed\n');
