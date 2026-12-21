#!/usr/bin/env node
/**
 * Behaviour of js/portal-tasks.js. Run: node tests/js/portal-tasks.test.cjs
 * PORTAL_TASKS_SRC overrides the file (mutation runner).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const srcPath = process.env.PORTAL_TASKS_SRC || path.join(__dirname, '..', '..', 'js', 'portal-tasks.js');
const sandbox = { window: {}, globalThis: {} };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(srcPath, 'utf8'), sandbox);
const { arrange, attention, isDone, isOverdue, isIsoDate } = sandbox.KzcPortalTasks;

const TODAY = '2026-12-21';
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
function ids(list) {
	return list.map((task) => task.id);
}
function task(row) {
	return Object.assign({ title: 'Task ' + row.id, statusKey: 'new', priority: 'normal', dueDate: null, doneAt: null }, row);
}

assert(isIsoDate('2026-12-21') === true, 'a real calendar day is a date');
assert(isIsoDate('2024-02-29') === true, 'a leap day is a date');
assert(isIsoDate('2023-02-29') === false, 'a non-leap 29 February is not a date');
assert(isIsoDate('2026-02-31') === false, '31 February is not a date');
assert(isIsoDate('2026-04-31') === false, '31 April is not a date');
assert(isIsoDate('2026-13-01') === false, 'month 13 is not a date');
assert(isIsoDate('2026-00-10') === false, 'month 0 is not a date');
assert(isIsoDate('2026-01-00') === false, 'day 0 is not a date');
assert(isIsoDate('2020-01-01T00:00:00') === false, 'a timestamp is not a calendar day');
assert(isIsoDate('2026-1-01') === false, 'an unpadded month is not a calendar day');
assert(isIsoDate(' 2026-01-01') === false, 'a padded date is not a calendar day');
assert(isIsoDate(null) === false, 'null is not a date');
assert(isIsoDate(20260101) === false, 'a number is not a date');
assert(isIsoDate('') === false, 'an empty string is not a date');

assert(isDone(task({ id: 1, statusKey: 'done' })) === true, 'status done is finished');
assert(isDone(task({ id: 1, statusKey: 'in_progress', doneAt: '2026-01-01' })) === false, 'a stamped doneAt does not finish a task that left the done column');
assert(isDone(null) === false, 'a missing task is not finished');
assert(isDone(task({ id: 1, statusKey: 'Done' })) === false, 'only the exact status key counts');

assert(isOverdue(task({ id: 1, dueDate: '2026-12-20' }), TODAY) === true, 'yesterday is overdue');
assert(isOverdue(task({ id: 1, dueDate: TODAY }), TODAY) === false, 'due today is not overdue');
assert(isOverdue(task({ id: 1, dueDate: '2026-12-22' }), TODAY) === false, 'tomorrow is not overdue');
assert(isOverdue(task({ id: 1, statusKey: 'done', dueDate: '2020-01-01' }), TODAY) === false, 'a finished task is not overdue');
assert(isOverdue(task({ id: 1, dueDate: '2020-01-01' }), 'yesterday') === false, 'a clock that is not a calendar day does not mark anything overdue');
assert(isOverdue(task({ id: 1, dueDate: '2020-01-01' }), '') === false, 'a missing today does not mark anything overdue');
assert(isOverdue(task({ id: 1, dueDate: '2020-01-01T00:00:00' }), TODAY) === false, 'a timestamp due date is not overdue');
assert(isOverdue(task({ id: 1, dueDate: '2026-02-31' }), TODAY) === false, 'an impossible due date is not overdue');
assert(isOverdue(null, TODAY) === false, 'a missing task is not overdue');

eq(attention(task({ id: 1, priority: 'normal', dueDate: '2020-01-01' }), TODAY), { rail: 'danger', labels: ['overdue'] }, 'an overdue ordinary task is danger and says overdue');
eq(attention(task({ id: 1, priority: 'urgent', dueDate: '2020-01-01' }), TODAY), { rail: 'danger', labels: ['overdue', 'urgent'] }, 'overdue and urgent both keep their words, one danger rail');
eq(attention(task({ id: 1, priority: 'high', dueDate: '2020-01-01' }), TODAY), { rail: 'danger', labels: ['overdue', 'high'] }, 'overdue wins the rail over high');
eq(attention(task({ id: 1, priority: 'urgent', dueDate: '2099-01-01' }), TODAY), { rail: 'danger', labels: ['urgent'] }, 'a future urgent task is danger without an overdue word');
eq(attention(task({ id: 1, priority: 'URGENT', dueDate: null }), TODAY), { rail: 'danger', labels: ['urgent'] }, 'priority is matched regardless of case');
eq(attention(task({ id: 1, priority: 'high', dueDate: '2099-01-01' }), TODAY), { rail: 'warning', labels: ['high'] }, 'high is a warning rail and that word only');
eq(attention(task({ id: 1, priority: 'High', dueDate: null }), TODAY), { rail: 'warning', labels: ['high'] }, 'High is the high priority');
eq(attention(task({ id: 1, priority: 'low', dueDate: '2099-01-01' }), TODAY), { rail: '', labels: [] }, 'low has no rail');
eq(attention(task({ id: 1, priority: 'normal', dueDate: TODAY }), TODAY), { rail: '', labels: [] }, 'due today has no rail');
eq(attention(task({ id: 1, priority: 'nope', dueDate: '2099-01-01' }), TODAY), { rail: '', labels: [] }, 'an unknown priority has no rail');
eq(attention(task({ id: 1, statusKey: 'done', priority: 'urgent', dueDate: '2020-01-01' }), TODAY), { rail: '', labels: [] }, 'a finished task has no rail even when it was urgent and late');
eq(attention(null, TODAY), { rail: '', labels: [] }, 'a missing task has no rail');

const rows = [
	task({ id: 1, title: 'Overdue low', priority: 'low', dueDate: '2020-06-01' }),
	task({ id: 2, title: 'Overdue urgent', priority: 'urgent', dueDate: '2020-01-02' }),
	task({ id: 3, title: 'Overdue unknown', priority: 'nope', dueDate: '2020-01-01' }),
	task({ id: 4, title: 'Future urgent late', priority: 'urgent', dueDate: '2099-12-01' }),
	task({ id: 5, title: 'Future urgent soon', priority: 'urgent', dueDate: '2099-01-01' }),
	task({ id: 6, title: 'High late', priority: 'high', dueDate: '2099-12-01' }),
	task({ id: 7, title: 'Low soon', priority: 'low', dueDate: '2099-02-01' }),
	task({ id: 8, title: 'Normal later', priority: 'normal', dueDate: '2099-06-01' }),
	task({ id: 9, title: 'Bravo undated', priority: 'normal', dueDate: null }),
	task({ id: 11, title: 'Alpha undated', priority: 'low', dueDate: '' }),
	task({ id: 12, title: 'Same', priority: 'normal', dueDate: '2099-03-01' }),
	task({ id: 10, title: 'Same', priority: 'normal', dueDate: '2099-03-01' }),
	task({ id: 13, title: 'Reopened', statusKey: 'in_progress', priority: 'normal', dueDate: '2020-01-01', doneAt: '2026-06-01' }),
	task({ id: 14, title: 'Older done', statusKey: 'done', priority: 'urgent', dueDate: '2020-01-01', doneAt: '2026-01-01' }),
	task({ id: 15, title: 'Newer done', statusKey: 'done', priority: 'high', dueDate: '2020-01-01', doneAt: '2026-06-01' }),
	task({ id: 16, title: 'Bravo same day', statusKey: 'done', doneAt: '2026-03-01' }),
	task({ id: 18, title: 'Alpha same day', statusKey: 'done', doneAt: '2026-03-01' }),
	task({ id: 19, title: 'No stamp', statusKey: 'done', doneAt: '2026-02-31' }),
	task({ id: 17, title: 'No stamp', statusKey: 'done', doneAt: null }),
	task({ id: 20, title: 'Due today', priority: 'normal', dueDate: TODAY }),
	task({ id: 21, title: 'Timestamp', priority: 'urgent', dueDate: '2020-01-01T00:00:00' }),
];
const input = rows.slice();
const arranged = arrange(input, TODAY);
eq(input.map((row) => row.id), rows.map((row) => row.id), 'arrange does not reorder the caller array');
eq(ids(arranged.open), [2, 13, 1, 3, 5, 4, 21, 6, 20, 7, 10, 12, 8, 11, 9], 'open tasks follow overdue, urgent, high, soonest date, then undated');
eq(ids(arranged.done), [15, 18, 16, 14, 17, 19], 'finished tasks are newest first, then title, and a fake date is last');

const urgentOnly = arrange([
	task({ id: 1, title: 'Late urgent', priority: 'urgent', dueDate: '2099-12-01' }),
	task({ id: 2, title: 'Early high', priority: 'high', dueDate: '2099-01-01' }),
], TODAY);
eq(ids(urgentOnly.open), [1, 2], 'a late urgent task stays above an earlier high task');

const highOnly = arrange([
	task({ id: 1, title: 'Late high', priority: 'high', dueDate: '2099-12-01' }),
	task({ id: 2, title: 'Early normal', priority: 'normal', dueDate: '2099-01-01' }),
], TODAY);
eq(ids(highOnly.open), [1, 2], 'a late high task stays above an earlier ordinary task');

const noClock = arrange([
	task({ id: 1, title: 'Urgent', priority: 'urgent', dueDate: null }),
	task({ id: 2, title: 'Dated', priority: 'normal', dueDate: '2099-01-01' }),
], '');
eq(ids(noClock.open), [1, 2], 'without a calendar day, urgent still leads and nothing is treated as overdue');

eq(arrange(null, TODAY), { open: [], done: [] }, 'a missing list is empty');
eq(arrange('tasks', TODAY), { open: [], done: [] }, 'a string list is empty');
eq(arrange(undefined, TODAY), { open: [], done: [] }, 'an undefined list is empty');
const dirty = arrange([null, 'nope', [{ id: 9 }], task({ id: 4, title: 'Kept' }), undefined], TODAY);
eq(ids(dirty.open), [4], 'holes and nested arrays are dropped');
assert((function () { arrange([{ priority: 1, dueDate: 5, title: null, statusKey: 0, id: 'x' }], TODAY); return true; })(), 'a corrupt row does not throw');

const empty = arrange([], TODAY);
eq(empty, { open: [], done: [] }, 'an empty list stays empty');

if (failures) {
	process.stderr.write(failures + ' failed\n');
	process.exit(1);
}
process.stdout.write('portal-tasks: ok\n');
