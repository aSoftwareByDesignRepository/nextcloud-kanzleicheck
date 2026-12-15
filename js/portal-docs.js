/**
 * Client-portal Dokumente decisions. No DOM.
 * portal-app.js applies the results. Tests mutate this file.
 * @license AGPL-3.0-or-later
 */
(function (root) {
	'use strict';

	/**
	 * Upload review state → badge variant + msgid.
	 * The server state enum is neu → eingesehen → abgelegt (one-way staff
	 * review). Unknown future states degrade to a neutral badge carrying
	 * the raw state — never a crash, never a silent drop.
	 */
	var UPLOAD_STATES = {
		neu: { variant: 'info', label: 'Received' },
		eingesehen: { variant: 'success', label: 'Viewed by the office' },
		abgelegt: { variant: '', label: 'Filed' },
	};

	function uploadState(state) {
		var known = UPLOAD_STATES[state];
		if (known) {
			return { variant: known.variant, label: known.label };
		}
		return { variant: '', label: typeof state === 'string' && state !== '' ? state : '?' };
	}

	/**
	 * Byte count → short human size. Older rows showed raw "<n> KB" which
	 * broke down at the 100MB cap (102400 KB). 0.5KB rounds up, matching
	 * the previous ceil behaviour on the shared-files list.
	 */
	function fmtSize(bytes) {
		var n = Number(bytes);
		if (!isFinite(n) || n < 0) {
			return '0 B';
		}
		if (n < 1024) {
			return Math.ceil(n) + ' B';
		}
		if (n < 1048576) {
			return Math.ceil(n / 1024) + ' KB';
		}
		var mb = n / 1048576;
		return (mb < 10 ? mb.toFixed(1) : String(Math.round(mb))) + ' MB';
	}

	/**
	 * Display name for one upload row: "You" for the signed-in identity,
	 * the resolved name for everyone else. Empty/missing names collapse
	 * to '' so the meta line never dangles a "· by".
	 */
	function uploadByline(upload, t) {
		if (upload && upload.mine === true) {
			return t('You');
		}
		var by = upload && typeof upload.by === 'string' ? upload.by : '';
		return by;
	}

	/**
	 * Meta line under the file name: "12 KB · 08.12.2026, 14:03 · You".
	 * Segments drop out when empty; at least the size segment always
	 * renders (fmtSize never returns '').
	 */
	function uploadRowModel(upload, opts) {
		var t = opts.t;
		var u = upload || {};
		var by = uploadByline(u, t);
		var when = typeof opts.when === 'string' ? opts.when : '';
		var segments = [fmtSize(u.size)];
		if (when !== '') {
			segments.push(when);
		}
		if (by !== '') {
			segments.push(by);
		}
		var st = uploadState(u.state);
		return {
			name: typeof u.fileName === 'string' ? u.fileName : '',
			meta: segments.join(' · '),
			stateVariant: st.variant,
			stateLabel: st.label,
		};
	}

	/**
	 * Rows per reveal step for the Dokumente lists. Ten keeps each card a
	 * short scan; deeper history stays one "Show more" tap away.
	 */
	var PAGE_SIZE = 10;

	/**
	 * Rows the next "Show N more" click reveals: min(PAGE_SIZE, remaining),
	 * never negative — callers may feed junk totals (NaN, strings) from a
	 * hand-mocked API and the button must degrade to nothing, not NaN.
	 */
	function nextPageCount(total, shown) {
		var t = Number(total), s = Number(shown);
		if (!isFinite(t) || !isFinite(s)) {
			return 0;
		}
		return Math.min(PAGE_SIZE, Math.max(0, Math.floor(t) - Math.floor(s)));
	}

	/**
	 * Slice for lists held fully in memory (shared files): rows [shown,
	 * shown + PAGE_SIZE). The sent ledger pages server-side instead — a
	 * keyset cursor keeps it stable while uploads land mid-scroll.
	 */
	function pageSlice(items, shown) {
		var list = Array.isArray(items) ? items : [];
		var s = Math.max(0, Math.floor(Number(shown) || 0));
		return list.slice(s, s + PAGE_SIZE);
	}

	/**
	 * Breadcrumb trail for a listing path "A/B/C" → [{name, path}] where
	 * each path drills back to that level (last crumb is the current one —
	 * the renderer marks it aria-current instead of linking it). A junk
	 * path (non-string, empty segments) degrades to [] = root only, never
	 * a crash.
	 */
	function crumbs(path) {
		if (typeof path !== 'string' || path === '') {
			return [];
		}
		var segs = path.split('/');
		var out = [];
		var acc = '';
		for (var i = 0; i < segs.length; i++) {
			if (segs[i] === '') {
				return [];
			}
			acc = i === 0 ? segs[i] : acc + '/' + segs[i];
			out.push({ name: segs[i], path: acc });
		}
		return out;
	}

	root.KzcPortalDocs = {
		uploadState: uploadState,
		crumbs: crumbs,
		fmtSize: fmtSize,
		uploadByline: uploadByline,
		uploadRowModel: uploadRowModel,
		PAGE_SIZE: PAGE_SIZE,
		nextPageCount: nextPageCount,
		pageSlice: pageSlice,
	};
})(typeof window !== 'undefined' ? window : globalThis);
