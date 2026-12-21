#!/usr/bin/env node
/**
 * Kills mutants in js/portal-tasks.js. Each edit must make portal-tasks.test.cjs fail.
 * Run: node tests/js/portal-tasks.mutation.cjs
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..', '..');
const srcPath = path.join(root, 'js', 'portal-tasks.js');
const testPath = path.join(__dirname, 'portal-tasks.test.cjs');
const original = fs.readFileSync(srcPath, 'utf8');

const mutants = [
	["typeof value !== 'string'", "typeof value === 'string'"],
	['!ISO_DATE.test(value)', 'ISO_DATE.test(value)'],
	['/^\\d{4}-\\d{2}-\\d{2}$/', '/^\\d{4}-\\d{2}-\\d{2}/'],
	['m - 1, d', 'm, d'],
	['getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d', 'true'],
	["task.statusKey === 'done'", "task.statusKey !== 'done'"],
	['isDone(task) || ', ''],
	['!isIsoDate(today) || ', ''],
	['!isIsoDate(task.dueDate)', 'isIsoDate(task.dueDate)'],
	['return task.dueDate < today;', 'return task.dueDate <= today;'],
	['return task.dueDate < today;', 'return task.dueDate > today;'],
	["labels.push('overdue');", "labels.push('high');"],
	["if (priority === 'urgent') {\n\t\t\tlabels.push('urgent');", "if (priority === 'high') {\n\t\t\tlabels.push('urgent');"],
	["labels.push('high');", "labels.push('urgent');"],
	["labels.indexOf('overdue') !== -1 || labels.indexOf('urgent') !== -1", "labels.indexOf('overdue') !== -1"],
	["labels.indexOf('overdue') !== -1 || labels.indexOf('urgent') !== -1", "labels.indexOf('urgent') !== -1"],
	["rail = 'danger';", "rail = 'warning';"],
	["else if (labels.indexOf('high') !== -1)", "if (labels.indexOf('high') !== -1)"],
	["rail = 'warning';", "rail = '';"],
	['if (!task || isDone(task)) {\n\t\t\treturn { rail: \'\', labels: [] };', 'if (!task) {\n\t\t\treturn { rail: \'\', labels: [] };'],
	['if (isOverdue(task, today)) {\n\t\t\treturn 0;\n\t\t}', 'if (isOverdue(task, today)) {\n\t\t\treturn 1;\n\t\t}'],
	["if (priority === 'urgent') {\n\t\t\treturn 1;\n\t\t}", "if (priority === 'urgent') {\n\t\t\treturn 2;\n\t\t}"],
	["if (priority === 'high') {\n\t\t\treturn 2;\n\t\t}", "if (priority === 'high') {\n\t\t\treturn 3;\n\t\t}"],
	['.toLowerCase()', ''],
	['? RANK[key] : 4', '? RANK[key] : 0'],
	['priorityRank(a) - priorityRank(b)', 'priorityRank(b) - priorityRank(a)'],
	['return a < b ? -1 : 1;', 'return a < b ? 1 : -1;'],
	['return -byDone;', 'return byDone;'],
	['return idOf(a) - idOf(b);', 'return idOf(b) - idOf(a);'],
	['return isIsoDate(task.dueDate) ? task.dueDate : UNDATED;', "return isIsoDate(task.dueDate) ? task.dueDate : '';"],
	['if (!Array.isArray(tasks))', 'if (Array.isArray(tasks))'],
	['|| Array.isArray(task)', ''],
	['if (isDone(task)) {\n\t\t\t\tdone.push(task);\n\t\t\t} else {\n\t\t\t\topen.push(task);', 'if (isDone(task)) {\n\t\t\t\topen.push(task);\n\t\t\t} else {\n\t\t\t\tdone.push(task);'],
	['open.sort(function (a, b) { return compareOpen(a, b, today); });', ''],
	['done.sort(compareDone);', ''],
	['if (!task || typeof task !== \'object\' || Array.isArray(task)) {\n\t\t\t\tcontinue;\n\t\t\t}', 'if (!task || typeof task !== \'object\' || Array.isArray(task)) {\n\t\t\t\topen.push(task);\n\t\t\t}'],
];

function run(file) {
	return spawnSync(process.execPath, [testPath], {
		env: Object.assign({}, process.env, { PORTAL_TASKS_SRC: file }),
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
let checked = 0;
for (const [from, to] of mutants) {
	if (!original.includes(from)) {
		process.stderr.write('MUTANT SOURCE MISSING: ' + JSON.stringify(from) + '\n');
		survived += 1;
		continue;
	}
	const count = original.split(from).length - 1;
	if (count !== 1) {
		process.stderr.write('MUTANT SOURCE NOT UNIQUE (' + count + '): ' + JSON.stringify(from) + '\n');
		survived += 1;
		continue;
	}
	checked += 1;
	const tmp = path.join(os.tmpdir(), 'kzc-portal-tasks-' + checked + '-' + process.pid + '.js');
	fs.writeFileSync(tmp, original.replace(from, to));
	const result = run(tmp);
	fs.unlinkSync(tmp);
	if (result.status === 0) {
		survived += 1;
		process.stderr.write('SURVIVED: ' + JSON.stringify(from) + ' → ' + JSON.stringify(to) + '\n');
	}
}

if (survived) {
	process.stderr.write(survived + ' mutant(s) survived\n');
	process.exit(1);
}
process.stdout.write('portal-tasks mutations: ' + checked + ' killed\n');
