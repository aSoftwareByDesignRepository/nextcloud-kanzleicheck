/**
 * Eingang section. Pure: no DOM.
 * The sidebar has one entry. Dateien is the file queue and opens first.
 * Anfragen, Mail-Prüfung and Fragebögen are the other pills.
 * An old Einreichungen address always opens Dateien, even if a tab is attached.
 */
(function (root) {
	'use strict';

	var FILES = 'files';
	var ALLOWED = { files: 1, requests: 1, holds: 1, forms: 1 };

	function norm(value) {
		if (typeof value !== 'string') {
			return '';
		}
		return value.trim().toLowerCase();
	}

	function tab(view, rawTab) {
		var v = norm(view);
		var t = norm(rawTab);
		if (v === 'uploads') {
			return FILES;
		}
		if (ALLOWED[t] === 1) {
			return t;
		}
		if (v === 'requests' || v === 'holds' || v === 'forms') {
			return v;
		}
		return FILES;
	}

	root.KzcStaffIntake = { tab: tab };
})(typeof window !== 'undefined' ? window : globalThis);
