/**
 * Mandanten / Personen directory. Pure: no DOM.
 * The sidebar has one entry. App admins switch lists with a pill.
 * Everyone else stays on the client list, including a crafted Personen URL.
 * The people query is always the live scope. Erased rows stay in the
 * database and never fill this list.
 */
(function (root) {
	'use strict';

	var CLIENTS = 'clients';
	var PEOPLE = 'people';
	var ORG_CAP = 8;

	function tab(view, rawTab, isAdmin) {
		if (isAdmin !== true) {
			return CLIENTS;
		}
		if (view === PEOPLE) {
			return PEOPLE;
		}
		if (typeof rawTab === 'string' && rawTab.trim().toLowerCase() === PEOPLE) {
			return PEOPLE;
		}
		return CLIENTS;
	}

	function listQuery(q, offset) {
		var query = typeof q === 'string' ? q : '';
		var off = typeof offset === 'number' ? offset : Number(offset);
		if (!Number.isFinite(off) || !Number.isInteger(off) || off < 0) {
			off = 0;
		}
		if (off > 10000) {
			off = 10000;
		}
		return { q: query, scope: 'live', offset: off };
	}

	function queryString(q, offset) {
		var p = listQuery(q, offset);
		return 'q=' + encodeURIComponent(p.q) + '&scope=' + p.scope + '&offset=' + String(p.offset);
	}

	function collectOrgs(orgs) {
		var out = [];
		var seen = {};
		if (!Array.isArray(orgs)) {
			return out;
		}
		for (var i = 0; i < orgs.length; i++) {
			var org = orgs[i];
			if (!org || typeof org !== 'object') {
				continue;
			}
			var id = org.id;
			var name = org.name;
			if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) {
				continue;
			}
			if (typeof name !== 'string' || name.trim() === '') {
				continue;
			}
			if (seen[id]) {
				continue;
			}
			seen[id] = true;
			out.push({ id: id, name: name.trim() });
		}
		return out;
	}

	function visibleOrgs(orgs) {
		var all = collectOrgs(orgs);
		return { shown: all.slice(0, ORG_CAP), extra: all.length > ORG_CAP ? all.length - ORG_CAP : 0 };
	}

	/**
	 * Erase dialog. A download that is still running must finish, and succeed,
	 * before the delete starts. A failed download never deletes.
	 * Cancel during the delete is ignored: the request is already in flight.
	 */
	function reduce(state, event) {
		if (!state || (state.phase !== 'open' && state.phase !== 'exporting' && state.phase !== 'erasing')) {
			return state || { phase: 'closed' };
		}
		if (event === 'cancel') {
			if (state.phase === 'erasing') {
				return state;
			}
			return { phase: 'closed' };
		}
		if (event === 'download') {
			if (state.phase !== 'open') {
				return state;
			}
			return { phase: 'exporting', eraseAfter: false };
		}
		if (event === 'export-ok') {
			if (state.phase !== 'exporting') {
				return state;
			}
			if (state.eraseAfter === true) {
				return { phase: 'erasing' };
			}
			return { phase: 'open' };
		}
		if (event === 'export-fail') {
			if (state.phase !== 'exporting') {
				return state;
			}
			return { phase: 'open' };
		}
		if (event === 'confirm') {
			if (state.phase === 'erasing') {
				return state;
			}
			if (state.phase === 'exporting') {
				return { phase: 'exporting', eraseAfter: true };
			}
			return { phase: 'erasing' };
		}
		if (event === 'erase-ok') {
			if (state.phase !== 'erasing') {
				return state;
			}
			return { phase: 'done' };
		}
		if (event === 'erase-fail') {
			if (state.phase !== 'erasing') {
				return state;
			}
			return { phase: 'open' };
		}
		return state;
	}

	root.KzcStaffDirectory = {
		tab: tab,
		queryString: queryString,
		visibleOrgs: visibleOrgs,
		reduce: reduce,
	};
})(typeof window !== 'undefined' ? window : globalThis);
