#!/usr/bin/env node
/**
 * Kills mutants in js/staff-directory.js.
 * Run: node tests/js/staff-directory.mutation.cjs
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..', '..');
const srcPath = path.join(root, 'js', 'staff-directory.js');
const testPath = path.join(__dirname, 'staff-directory.test.cjs');
const original = fs.readFileSync(srcPath, 'utf8');

const mutants = [
	['if (isAdmin !== true)', 'if (isAdmin === true)'],
	["if (view === PEOPLE)", "if (view !== PEOPLE)"],
	["rawTab.trim().toLowerCase() === PEOPLE", "rawTab.trim() === PEOPLE"],
	["return PEOPLE;\n\t\t}\n\t\treturn CLIENTS;", "return CLIENTS;\n\t\t}\n\t\treturn PEOPLE;"],
	["scope: 'live'", "scope: 'erased'"],
	['off < 0', 'off > 0'],
	['off > 10000', 'off > 10001'],
	['!Number.isInteger(off)', 'Number.isInteger(off)'],
	['all.slice(0, ORG_CAP)', 'all.slice(0, ORG_CAP + 1)'],
	['all.length - ORG_CAP : 0', '0 : all.length - ORG_CAP'],
	['id <= 0', 'id < 0'],
	["typeof name !== 'string'", "typeof name === 'string'"],
	['if (seen[id])', 'if (!seen[id])'],
	["event === 'cancel'", "event === 'download'"],
	["if (state.phase === 'erasing') {\n\t\t\t\treturn state;\n\t\t\t}\n\t\t\treturn { phase: 'closed' };", "return { phase: 'closed' };"],
	['eraseAfter: false', 'eraseAfter: true'],
	['if (state.eraseAfter === true)', 'if (state.eraseAfter !== true)'],
	["event === 'export-fail'", "event === 'export-ok'"],
	["if (state.phase === 'exporting') {\n\t\t\t\treturn { phase: 'exporting', eraseAfter: true };\n\t\t\t}", "if (state.phase === 'exporting') {\n\t\t\t\treturn state;\n\t\t\t}"],
	["if (state.phase === 'erasing') {\n\t\t\t\treturn state;\n\t\t\t}\n\t\t\tif (state.phase === 'exporting')", "if (state.phase === 'exporting')"],
	["event === 'erase-ok'", "event === 'erase-fail'"],
	["return { phase: 'done' };", "return { phase: 'open' };"],
	["event === 'erase-fail'", "event === 'confirm'"],
	["return { phase: 'erasing' };\n\t\t}\n\t\tif (event === 'erase-ok')", "return { phase: 'open' };\n\t\t}\n\t\tif (event === 'erase-ok')"],
];

let failed = 0;
for (const [from, to] of mutants) {
	const count = original.split(from).length - 1;
	if (count !== 1) {
		process.stderr.write('MUTANT NOT UNIQUE (' + count + '): ' + from.slice(0, 80) + '\n');
		failed += 1;
		continue;
	}
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kzc-dir-'));
	const mutantPath = path.join(dir, 'staff-directory.js');
	fs.writeFileSync(mutantPath, original.replace(from, to));
	const run = spawnSync(process.execPath, [testPath], {
		env: Object.assign({}, process.env, { STAFF_DIRECTORY_SRC: mutantPath }),
		encoding: 'utf8',
	});
	if (run.status === 0) {
		failed += 1;
		process.stderr.write('SURVIVED: ' + from.slice(0, 90) + '\n');
	}
	fs.rmSync(dir, { recursive: true, force: true });
}

if (failed) {
	process.stderr.write(failed + ' mutation problems\n');
	process.exit(1);
}
process.stdout.write(mutants.length + ' staff-directory mutations killed\n');
