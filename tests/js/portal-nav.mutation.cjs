#!/usr/bin/env node
/**
 * Kills mutants in js/portal-nav.js. Each edit must make portal-nav.test.cjs fail.
 * Run: node tests/js/portal-nav.mutation.cjs
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..', '..');
const srcPath = path.join(root, 'js', 'portal-nav.js');
const testPath = path.join(__dirname, 'portal-nav.test.cjs');
const original = fs.readFileSync(srcPath, 'utf8');

const mutants = [
	["requested !== 'pick'", "requested === 'pick'"],
	['!hasOrg && multiOrg', 'hasOrg && multiOrg'],
	['allow.indexOf(requested) === -1', 'allow.indexOf(requested) !== -1'],
	['open = !open', 'open = open'],
	["focus = open ? 'nav' : 'toggle'", "focus = 'keep'"],
	['if (open && !desktop)', 'if (!open && !desktop)'],
	['inert: !desktop && !open', 'inert: desktop && !open'],
	['if (!desktop)', 'if (desktop)'],
	["item.itemKind === 'confirm'", "item.itemKind !== 'confirm'"],
	["item.kind === 'approval'", "item.kind !== 'approval'"],
	['!item.itemId', 'item.itemId'],
	["return ['confirm']", "return ['upload']"],
	["return ['upload']", "return ['confirm']"],
	['item.title == null', 'item.title != null'],
	['item.hint ?', '!item.hint ?'],
	['item.rejectReason ?', '!item.rejectReason ?'],
	['item.deadline ?', '!item.deadline ?'],
	['item.overdue === true', 'item.overdue !== true'],
	["item.state === 'delivered'", "item.state !== 'delivered'"],
	["? [] : ['replace']", "? [] : ['upload']"],
	["return 'waiting'", "return 'todo'"],
	["item.requestTitle ? String", "item.title ? String"],
	["Array.isArray(item.deliveredFiles)", "Array.isArray(item.deliveredAt)"],
	["return 'mailto:' + email", "return ''"],
	['|| !/^[A-Za-z0-9._%+-]+@', '|| /^[A-Za-z0-9._%+-]+@'],
	["typeof email !== 'string'", "typeof email === 'string'"],
	['return url;', "return '';"],
	['|| !/^https?:\\/\\//i.test(url)', '|| /^https?:\\/\\//i.test(url)'],
	["typeof url !== 'string'", "typeof url === 'string'"],
	['/^https?:\\/\\//i', '/^https:\\/\\//i'],
];

function run(file) {
	return spawnSync(process.execPath, [testPath], {
		env: Object.assign({}, process.env, { PORTAL_NAV_SRC: file }),
		encoding: 'utf8',
	});
}

const baseline = run(srcPath);
if (baseline.status !== 0) {
	process.stderr.write(baseline.stdout + baseline.stderr);
	process.stderr.write('baseline tests failed — mutations not run\n');
	process.exit(1);
}

let survived = 0;
for (const [from, to] of mutants) {
	if (!original.includes(from)) {
		process.stderr.write('MUTANT SOURCE MISSING: ' + from + '\n');
		survived += 1;
		continue;
	}
	const tmp = path.join(os.tmpdir(), 'kzc-portal-nav-' + survived + '-' + process.pid + '.js');
	fs.writeFileSync(tmp, original.replace(from, to));
	const result = run(tmp);
	fs.unlinkSync(tmp);
	if (result.status === 0) {
		survived += 1;
		process.stderr.write('SURVIVED: ' + from + ' → ' + to + '\n');
	}
}

if (survived) {
	process.stderr.write(survived + ' mutant(s) survived\n');
	process.exit(1);
}
process.stdout.write('portal-nav mutations: ' + mutants.length + ' killed\n');
