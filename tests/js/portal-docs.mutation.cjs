#!/usr/bin/env node
/**
 * Kills mutants in js/portal-docs.js. Each edit must make portal-docs.test.cjs fail.
 * Run: node tests/js/portal-docs.mutation.cjs
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..', '..');
const srcPath = path.join(root, 'js', 'portal-docs.js');
const testPath = path.join(__dirname, 'portal-docs.test.cjs');
const original = fs.readFileSync(srcPath, 'utf8');

const mutants = [
	["variant: 'info', label: 'Received'", "variant: 'success', label: 'Received'"],
	["variant: 'success', label: 'Viewed by the office'", "variant: 'info', label: 'Viewed by the office'"],
	["variant: '', label: 'Filed'", "variant: 'danger', label: 'Filed'"],
	['if (known)', 'if (!known)'],
	["state !== '' ? state : '?'", "state === '' ? state : '?'"],
	['!isFinite(n) || n < 0', 'isFinite(n) && n < 0'],
	['n < 1024', 'n <= 1024'],
	['n < 1048576', 'n <= 1048576'],
	['mb < 10 ? mb.toFixed(1) : String(Math.round(mb))', 'String(Math.round(mb))'],
	["Math.ceil(n) + ' B'", "Math.floor(n) + ' B'"],
	["Math.ceil(n / 1024) + ' KB'", "Math.round(n / 1024) + ' KB'"],
	['upload.mine === true', 'upload.mine !== true'],
	["typeof upload.by === 'string' ? upload.by : ''", "upload.by"],
	["when !== ''", "when === ''"],
	["by !== ''", "by === ''"],
	["typeof u.fileName === 'string' ? u.fileName : ''", "u.fileName"],
	['Math.min(PAGE_SIZE, Math.max(0, Math.floor(t) - Math.floor(s)))', 'Math.max(0, Math.floor(t) - Math.floor(s))'],
	['Math.min(PAGE_SIZE, Math.max(0, Math.floor(t) - Math.floor(s)))', 'Math.min(PAGE_SIZE, Math.floor(t) - Math.floor(s))'],
	['Math.floor(t) - Math.floor(s)', 'Math.floor(t) + Math.floor(s)'],
	['!isFinite(t) || !isFinite(s)', 'isFinite(t) && isFinite(s)'],
	['list.slice(s, s + PAGE_SIZE)', 'list.slice(s, s + PAGE_SIZE + 1)'],
	['Math.max(0, Math.floor(Number(shown) || 0))', 'Math.min(0, Math.floor(Number(shown) || 0))'],
	['Array.isArray(items) ? items : []', 'items'],
	['var PAGE_SIZE = 10;', 'var PAGE_SIZE = 50;'],
];

function run(file) {
	return spawnSync(process.execPath, [testPath], {
		env: Object.assign({}, process.env, { PORTAL_DOCS_SRC: file }),
		encoding: 'utf8',
	});
}

const baseline = run(srcPath);
if (baseline.status !== 0) {
	process.stderr.write(baseline.stdout + baseline.stderr);
	process.stderr.write('baseline test run failed — fix the test first\n');
	process.exit(1);
}

let survived = 0;
for (const [from, to] of mutants) {
	if (!original.includes(from)) {
		process.stderr.write('mutant source not found: ' + from + '\n');
		survived += 1;
		continue;
	}
	const tmp = path.join(os.tmpdir(), 'portal-docs-mut-' + Math.random().toString(36).slice(2) + '.js');
	fs.writeFileSync(tmp, original.replace(from, to));
	const res = run(tmp);
	fs.unlinkSync(tmp);
	if (res.status === 0) {
		process.stderr.write('SURVIVED: ' + from + ' -> ' + to + '\n');
		survived += 1;
	}
}

if (survived > 0) {
	process.stderr.write(survived + ' mutant(s) survived\n');
	process.exit(1);
}
process.stdout.write('portal-docs: ' + mutants.length + ' mutants killed\n');
