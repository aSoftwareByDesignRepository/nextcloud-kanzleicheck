/**
 * Guest chat transcript decisions. No DOM.
 * portal-app.js and the companion apply the results. Tests mutate this file.
 * @license AGPL-3.0-or-later
 */
(function (root) {
	'use strict';

	/** Distance from the bottom, in px, that still counts as "reading the latest". */
	var TAIL_PX = 80;
	/** Pill stays a short label. Anything past this is still "many". */
	var AWAY_CAP = 99;

	function kindOf(m) {
		if (!m || typeof m !== 'object') {
			return '';
		}
		return typeof m.kind === 'string' ? m.kind : '';
	}

	function isMine(m) {
		return !!(m && m.mine === true);
	}

	/**
	 * Name to show on the first bubble of someone else's run.
	 * Own bubbles stay unnamed ("You" on every line is noise).
	 * Staff with no display name return '' so the painter can say "The office"
	 * instead of a uid. Other people's raw author is used only when no
	 * display name was sent.
	 */
	function displayName(m) {
		if (!m || typeof m !== 'object' || isMine(m) || kindOf(m) === 'system') {
			return '';
		}
		var named = typeof m.authorName === 'string' ? m.authorName.trim() : '';
		var author = typeof m.author === 'string' ? m.author.trim() : '';
		if (named !== '' && kindOf(m) === 'staff' && named === author) {
			return '';
		}
		if (named !== '') {
			return named;
		}
		if (kindOf(m) === 'staff') {
			return '';
		}
		return typeof m.author === 'string' ? m.author.trim() : '';
	}

	function runKey(m) {
		if (!m || typeof m !== 'object' || kindOf(m) === 'system') {
			return 'system';
		}
		if (isMine(m)) {
			return 'mine';
		}
		return 'other:' + kindOf(m) + ':' + displayName(m);
	}

	/**
	 * Local calendar day. Invalid timestamps return '' so they never
	 * glue two real days together or split one.
	 */
	function dayKey(iso) {
		var d = new Date(iso);
		if (isNaN(d.getTime())) {
			return '';
		}
		return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
	}

	/**
	 * One step of an append-only paint.
	 * grouped: this bubble continues the previous speaker's run.
	 * showName: first bubble of someone else's run (staff with no name still true).
	 * showTime: every real bubble keeps its clock. A later message does not take it.
	 * clearPrevTime: this bubble continues the previous run (grouping only).
	 * A day change, an unread divider, or a system line ends the run.
	 */
	function step(prev, next, breaks) {
		var empty = { grouped: false, showName: false, showTime: false, clearPrevTime: false };
		if (!next || typeof next !== 'object') {
			return empty;
		}
		var flags = breaks && typeof breaks === 'object' ? breaks : {};
		var dayBreak = flags.dayBreak === true;
		var unreadBreak = flags.unreadBreak === true;
		var nextSystem = kindOf(next) === 'system';
		var prevOk = !!(prev && typeof prev === 'object' && kindOf(prev) !== 'system');
		var same = prevOk && !dayBreak && !unreadBreak && !nextSystem && runKey(prev) === runKey(next);
		var name = displayName(next);
		return {
			grouped: same,
			showName: !same && !nextSystem && !isMine(next) && (name !== '' || kindOf(next) === 'staff'),
			showTime: !nextSystem,
			clearPrevTime: same,
		};
	}

	/**
	 * Full-thread plan. Every real bubble keeps showTime. clearPrevTime
	 * only marks a continuation so the painter can tighten the gap.
	 * lastRead <= 0 paints no unread divider (the guest has no marker yet,
	 * or the marker is the whole thread).
	 */
	function planThread(messages, lastRead) {
		if (!Array.isArray(messages)) {
			return [];
		}
		var read = typeof lastRead === 'number' && isFinite(lastRead) ? lastRead : 0;
		var out = [];
		var prev = null;
		var day = '';
		var unreadDone = !(read > 0);
		for (var i = 0; i < messages.length; i++) {
			var m = messages[i];
			var key = dayKey(m && m.createdAt);
			var dayBreak = key !== '' && key !== day;
			if (key !== '') {
				day = key;
			}
			var unreadBreak = false;
			if (!unreadDone && m && m.mine !== true && typeof m.id === 'number' && m.id > read) {
				unreadBreak = true;
				unreadDone = true;
			}
			var plan = step(prev, m, { dayBreak: dayBreak, unreadBreak: unreadBreak });
			out.push({
				grouped: plan.grouped,
				showName: plan.showName,
				showTime: plan.showTime,
				dayBreak: dayBreak,
				dayKey: key,
				unreadBreak: unreadBreak,
			});
			prev = m && typeof m === 'object' ? m : null;
		}
		return out;
	}

	/**
	 * Follow the tail only when the guest is already near it, and never
	 * while a history window is open. Non-finite distances do not stick:
	 * a bad measurement must not yank the list.
	 */
	function stickToTail(distancePx, windowed) {
		if (windowed === true) {
			return false;
		}
		var d = Number(distancePx);
		if (!isFinite(d)) {
			return false;
		}
		return d < TAIL_PX;
	}

	function awayCount(prev, added, stick) {
		if (stick === true) {
			return 0;
		}
		var base = Math.floor(Number(prev));
		if (!isFinite(base) || base < 0) {
			base = 0;
		}
		var n = Math.floor(Number(added));
		if (!isFinite(n) || n < 0) {
			n = 0;
		}
		var sum = base + n;
		if (sum > AWAY_CAP) {
			return AWAY_CAP;
		}
		return sum;
	}

	/** A file alone is a message. Whitespace is not. */
	/**
	 * 'read' when the office cursor covers this server id.
	 * 'sending' only for a bubble that has no server id yet.
	 * Anything else is silence: a missing cursor must not claim "read".
	 */
	function receipt(id, officeLastRead, pending) {
		if (pending === true) {
			return 'sending';
		}
		var n = Number(id);
		var read = Number(officeLastRead);
		if (!isFinite(n) || n <= 0) {
			return '';
		}
		if (!isFinite(read) || read <= 0) {
			return '';
		}
		if (n > read) {
			return '';
		}
		return 'read';
	}

	function composerCanSend(text, hasAttachment) {
		if (hasAttachment === true) {
			return true;
		}
		if (typeof text !== 'string') {
			return false;
		}
		return text.trim() !== '';
	}

	/**
	 * Pixel height for the composer. 0 means "leave the CSS min-height"
	 * (the field is not laid out yet). Otherwise clamp to maxPx.
	 */
	function composerHeight(scrollHeight, maxPx) {
		var s = Number(scrollHeight);
		if (!isFinite(s) || s <= 0) {
			return 0;
		}
		var px = Math.ceil(s);
		var m = Number(maxPx);
		if (!isFinite(m) || m <= 0) {
			return px;
		}
		return Math.min(px, Math.ceil(m));
	}

	/**
	 * Avatar URLs are painted into img.src. Only http(s) without
	 * credentials. javascript:, data:, and protocol-relative URLs are dropped.
	 */
	function safeAvatar(url) {
		if (typeof url !== 'string') {
			return '';
		}
		var s = url.trim();
		if (s.length === 0 || s.length > 2000) {
			return '';
		}
		if (!/^https?:\/\//i.test(s)) {
			return '';
		}
		var parsed;
		try {
			parsed = new URL(s);
		} catch (e) {
			return '';
		}
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
			return '';
		}
		if (parsed.username !== '' || parsed.password !== '') {
			return '';
		}
		return parsed.href;
	}

	/**
	 * First contact with a real name wins. Everyone else is skipped.
	 * No contact → title is the org name (may be '') and the painter
	 * supplies "The office". Role is staff-authored text, returned raw.
	 */
	function chatHeader(orgName, contacts) {
		var org = typeof orgName === 'string' ? orgName.trim() : '';
		var list = Array.isArray(contacts) ? contacts : [];
		for (var i = 0; i < list.length; i++) {
			var c = list[i];
			if (!c || typeof c !== 'object' || typeof c.name !== 'string') {
				continue;
			}
			var name = c.name.trim();
			if (name === '') {
				continue;
			}
			var role = typeof c.role === 'string' ? c.role.trim() : '';
			return { title: name, role: role, avatarUrl: safeAvatar(c.avatarUrl), person: true };
		}
		return { title: org, role: '', avatarUrl: '', person: false };
	}

	root.KzcChatTranscript = {
		TAIL_PX: TAIL_PX,
		displayName: displayName,
		runKey: runKey,
		dayKey: dayKey,
		step: step,
		planThread: planThread,
		stickToTail: stickToTail,
		awayCount: awayCount,
		receipt: receipt,
		composerCanSend: composerCanSend,
		composerHeight: composerHeight,
		safeAvatar: safeAvatar,
		chatHeader: chatHeader,
	};
})(typeof window !== 'undefined' ? window : globalThis);
