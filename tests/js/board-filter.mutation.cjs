#!/usr/bin/env node
/**
 * Kills mutants in js/board-filter.js. Each edit must make board-filter.test.cjs fail.
 * Run: node tests/js/board-filter.mutation.cjs
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..', '..');
const srcPath = path.join(root, 'js', 'board-filter.js');
const testPath = path.join(__dirname, 'board-filter.test.cjs');
const original = fs.readFileSync(srcPath, 'utf8');

const mutants = [
	["reason === 'filter'", "reason !== 'filter'"],
	['restoreFilter: true', 'restoreFilter: false'],
	['parkFocus: false', 'parkFocus: true'],
	['parkFocus: true', 'parkFocus: false'],
	['!state || state.connected !== true', 'state.connected !== true'],
	['state.connected !== true', 'state.connected === true'],
	['state.suppressed === true', 'state.suppressed !== true'],
	['state.activeIsInput === true', 'state.activeIsInput !== true'],
	['state.activeInList === true', 'state.activeInList !== true'],
	['armed === true', 'armed !== true'],
	['plan.restoreFilter !== true', 'plan.restoreFilter === true'],
	["focusId === 'kzc-bf-orgId'", "focusId !== 'kzc-bf-orgId'"],
	['comboArmed === true && !!orgId', 'comboArmed !== true && !!orgId'],
	['comboArmed === true && !!orgId', 'comboArmed === true || !!orgId'],
	['if (focusId) return { park: false, focusId: focusId };', 'if (!focusId) return { park: false, focusId: focusId };'],
];

function run(file) {
	return spawnSync(process.execPath, [testPath], {
		env: Object.assign({}, process.env, { BOARD_FILTER_SRC: file }),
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
let killed = 0;
for (const [from, to] of mutants) {
	if (!original.includes(from)) {
		process.stderr.write('MUTANT SOURCE MISSING: ' + from + '\n');
		survived += 1;
		continue;
	}
	const tmp = path.join(os.tmpdir(), 'kzc-board-filter-' + killed + '-' + process.pid + '.js');
	fs.writeFileSync(tmp, original.replace(from, to));
	const result = run(tmp);
	fs.unlinkSync(tmp);
	if (result.status === 0) {
		survived += 1;
		process.stderr.write('SURVIVED: ' + from + ' → ' + to + '\n');
	} else {
		killed += 1;
	}
}

process.stdout.write('killed ' + killed + '/' + (killed + survived) + '\n');
process.exit(survived === 0 ? 0 : 1);
