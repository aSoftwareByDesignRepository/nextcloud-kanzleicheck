/**
 * Client-portal navigation decisions. No DOM.
 * portal-app.js applies the result. Tests mutate this file.
 * @license AGPL-3.0-or-later
 */
(function (root) {
	'use strict';

	/**
	 * Which view a menu action opens.
	 * A multi-org session with no organisation chosen always lands on the picker.
	 * Anything outside the server allow-list (including the retired "more") opens Home.
	 */
	function resolveView(requested, allow, hasOrg, multiOrg) {
		if (requested !== 'pick' && !hasOrg && multiOrg) {
			return 'pick';
		}
		if (requested === 'pick') {
			return 'pick';
		}
		if (!Array.isArray(allow) || allow.indexOf(requested) === -1) {
			return 'start';
		}
		return requested;
	}

	/**
	 * Next drawer state.
	 * state: { open:boolean, desktop:boolean }
	 * action: { type:'toggle'|'close'|'escape'|'outside'|'viewport', desktop?:boolean }
	 * focus: 'nav' (move into the menu), 'toggle' (return to Menu), 'keep' (caller decides).
	 * A closed phone menu is inert so it cannot be tabbed to.
	 */
	function nextNavState(state, action) {
		var desktop = action && action.type === 'viewport' ? !!action.desktop : !!state.desktop;
		var open = !!state.open;
		var focus = 'keep';
		var type = action && action.type;
		if (type === 'toggle') {
			if (!desktop) {
				open = !open;
				focus = open ? 'nav' : 'toggle';
			}
		} else if (type === 'close') {
			open = false;
		} else if (type === 'escape' || type === 'outside') {
			if (open && !desktop) {
				open = false;
				focus = 'toggle';
			}
		} else if (type === 'viewport') {
			if (desktop) {
				open = false;
			}
		}
		return {
			open: open,
			desktop: desktop,
			inert: !desktop && !open,
			focus: focus,
		};
	}

	/**
	 * Which buttons a Start card offers.
	 * Confirm only exists for a confirmation item. An upload item never gets it.
	 * A missing itemKind is treated as an upload so an old payload cannot offer
	 * a confirmation the server will reject.
	 * @return {string[]}
	 */
	function todoActions(item) {
		if (!item || typeof item !== 'object') {
			return [];
		}
		if (item.kind === 'approval') {
			return ['approve', 'reject'];
		}
		if (item.kind === 'form') {
			return ['open'];
		}
		if (item.kind !== 'request' || !item.itemId) {
			return [];
		}
		if (item.itemKind === 'confirm') {
			return ['confirm'];
		}
		if (item.itemKind === 'form' && item.formId) {
			return ['open'];
		}
		return ['upload'];
	}

	/**
	 * The cells of one Start-page row. Titles, hints and reject reasons are
	 * returned as text. The caller must not put them through innerHTML.
	 * overdue is only the boolean true — a truthy string must not paint Overdue.
	 */
	function todoRowModel(item) {
		if (!item || typeof item !== 'object') {
			return { title: '', hint: '', reject: '', due: '', overdue: false, actions: [] };
		}
		return {
			title: item.title == null ? '' : String(item.title),
			hint: item.hint ? String(item.hint) : '',
			reject: item.rejectReason ? String(item.rejectReason) : '',
			due: item.deadline ? String(item.deadline) : '',
			overdue: item.overdue === true,
			actions: todoActions(item),
		};
	}

	/**
	 * A contact address may become a mailto link only when it is an email.
	 * Anything else (including javascript:) is not a link.
	 */
	function safeMailto(email) {
		if (typeof email !== 'string' || !/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) {
			return '';
		}
		return 'mailto:' + email;
	}

	/**
	 * Booking links leave the portal. Only http and https are allowed.
	 */
	function safeHttpUrl(url) {
		if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
			return '';
		}
		return url;
	}

	root.KzcPortalNav = {
		resolveView: resolveView,
		nextNavState: nextNavState,
		todoActions: todoActions,
		todoRowModel: todoRowModel,
		safeMailto: safeMailto,
		safeHttpUrl: safeHttpUrl,
	};
})(typeof window !== 'undefined' ? window : globalThis);
