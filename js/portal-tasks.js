/**
 * Client-portal Aufgaben order and attention.
 * No DOM. portal-app.js paints the result. Tests mutate this file.
 *
 * Open rows: overdue, then urgent, then high, then soonest due date,
 * then tasks with no date. Done rows (status done) are a separate list,
 * newest finished day first. A rail is danger for overdue or urgent,
 * warning for high, and absent otherwise. Words travel with the rail.
 *
 * @license AGPL-3.0-or-later
 */
(function (root) {
	'use strict';

	var ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
	var RANK = Object.create(null);
	RANK.urgent = 0;
	RANK.high = 1;
	RANK.normal = 2;
	RANK.low = 3;
	var UNDATED = '9999-99-99';

	function isIsoDate(value) {
		if (typeof value !== 'string' || !ISO_DATE.test(value)) {
			return false;
		}
		var y = +value.slice(0, 4);
		var m = +value.slice(5, 7);
		var d = +value.slice(8, 10);
		var dt = new Date(Date.UTC(y, m - 1, d));
		return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
	}

	function isDone(task) {
		return !!task && task.statusKey === 'done';
	}

	function priorityKey(task) {
		return String(task && task.priority || '').toLowerCase();
	}

	function priorityRank(task) {
		var key = priorityKey(task);
		return Object.prototype.hasOwnProperty.call(RANK, key) ? RANK[key] : 4;
	}

	/**
	 * Past calendar day only. Today is not overdue. A finished task is not
	 * overdue. Anything that is not YYYY-MM-DD is not a date.
	 */
	function isOverdue(task, today) {
		if (!task || isDone(task) || !isIsoDate(today) || !isIsoDate(task.dueDate)) {
			return false;
		}
		return task.dueDate < today;
	}

	function attention(task, today) {
		if (!task || isDone(task)) {
			return { rail: '', labels: [] };
		}
		var labels = [];
		if (isOverdue(task, today)) {
			labels.push('overdue');
		}
		var priority = priorityKey(task);
		if (priority === 'urgent') {
			labels.push('urgent');
		} else if (priority === 'high') {
			labels.push('high');
		}
		var rail = '';
		if (labels.indexOf('overdue') !== -1 || labels.indexOf('urgent') !== -1) {
			rail = 'danger';
		} else if (labels.indexOf('high') !== -1) {
			rail = 'warning';
		}
		return { rail: rail, labels: labels };
	}

	/**
	 * 0 overdue, 1 urgent, 2 high, 3 has a real due date, 4 the rest.
	 * Overdue wins over priority so a late low task stays above a future urgent one.
	 */
	function bucket(task, today) {
		if (isOverdue(task, today)) {
			return 0;
		}
		var priority = priorityKey(task);
		if (priority === 'urgent') {
			return 1;
		}
		if (priority === 'high') {
			return 2;
		}
		if (isIsoDate(task.dueDate)) {
			return 3;
		}
		return 4;
	}

	function dueKey(task) {
		return isIsoDate(task.dueDate) ? task.dueDate : UNDATED;
	}

	function titleKey(task) {
		return String(task && task.title || '');
	}

	function idOf(task) {
		var n = Number(task && task.id);
		return Number.isFinite(n) ? n : 0;
	}

	function cmpAsc(a, b) {
		if (a === b) {
			return 0;
		}
		return a < b ? -1 : 1;
	}

	function cmpId(a, b) {
		return idOf(a) - idOf(b);
	}

	function compareOpen(a, b, today) {
		var ba = bucket(a, today);
		var bb = bucket(b, today);
		if (ba !== bb) {
			return ba - bb;
		}
		if (ba === 0 || ba === 1) {
			var byPriority = priorityRank(a) - priorityRank(b);
			if (byPriority !== 0) {
				return byPriority;
			}
		}
		var byDue = cmpAsc(dueKey(a), dueKey(b));
		if (byDue !== 0) {
			return byDue;
		}
		var byTitle = cmpAsc(titleKey(a), titleKey(b));
		if (byTitle !== 0) {
			return byTitle;
		}
		return cmpId(a, b);
	}

	function doneKey(task) {
		return isIsoDate(task.doneAt) ? task.doneAt : '';
	}

	function compareDone(a, b) {
		var byDone = cmpAsc(doneKey(a), doneKey(b));
		if (byDone !== 0) {
			return -byDone;
		}
		var byTitle = cmpAsc(titleKey(a), titleKey(b));
		if (byTitle !== 0) {
			return byTitle;
		}
		return cmpId(a, b);
	}

	function arrange(tasks, today) {
		var open = [];
		var done = [];
		if (!Array.isArray(tasks)) {
			return { open: open, done: done };
		}
		for (var i = 0; i < tasks.length; i++) {
			var task = tasks[i];
			if (!task || typeof task !== 'object' || Array.isArray(task)) {
				continue;
			}
			if (isDone(task)) {
				done.push(task);
			} else {
				open.push(task);
			}
		}
		open.sort(function (a, b) { return compareOpen(a, b, today); });
		done.sort(compareDone);
		return { open: open, done: done };
	}

	root.KzcPortalTasks = {
		arrange: arrange,
		attention: attention,
		isDone: isDone,
		isOverdue: isOverdue,
		isIsoDate: isIsoDate,
	};
})(typeof window !== 'undefined' ? window : globalThis);
