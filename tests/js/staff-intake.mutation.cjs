#!/usr/bin/env node
/**
 * Kills mutants in js/staff-intake.js.
 * Run: node tests/js/staff-intake.mutation.cjs
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..', '..');
const srcPath = path.join(root, 'js', 'staff-intake.js');
const testPath = path.join(__dirname, 'staff-intake.test.cjs');
const original = fs.readFileSync(srcPath, 'utf8');

const mutants = [
	["if (v === 'uploads')", "if (v !== 'uploads')"],
	['return value.trim().toLowerCase();', 'return value.trim();'],
	['return value.trim().toLowerCase();', 'return value.toLowerCase();'],
	["if (ALLOWED[t] === 1)", "if (ALLOWED[t] !== 1)"],
	["if (v === 'requests' || v === 'holds' || v === 'forms')", "if (v === 'requests')"],
	["\t\treturn FILES;\n\t}", "\t\treturn 'requests';\n\t}"],
];

let failed = 0;
for (const [from, to] of mutants) {
	const hits = original.split(from).length - 1;
	if (hits !== 1) {
		console.error('not unique (' + hits + '): ' + from);
		failed++;
		continue;
	}
	const tmp = path.join(os.tmpdir(), 'kzc-staff-intake-' + process.pid + '.js');
	fs.writeFileSync(tmp, original.replace(from, to));
	const r = spawnSync(process.execPath, [testPath], { env: { ...process.env, STAFF_INTAKE_SRC: tmp }, encoding: 'utf8' });
	fs.unlinkSync(tmp);
	if (r.status === 0) {
		console.error('SURVIVED: ' + from + ' → ' + to);
		failed++;
	}
}
if (failed) {
	console.error(failed + ' staff-intake mutation(s) not killed');
	process.exit(1);
}
console.log(mutants.length + ' staff-intake mutations killed');
