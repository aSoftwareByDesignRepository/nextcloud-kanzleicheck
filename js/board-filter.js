/**
 * Board filter decisions. No DOM.
 * staff-app.js applies the rebuild and drag-click results.
 * The combobox kernel calls pickerListMayOpen so a search that returns
 * after the reader has left the field cannot open the list.
 * @license AGPL-3.0-or-later
 */
(function (root) {
	'use strict';

	/**
	 * A quiet board rebuild restores the filter control only when the
	 * rebuild itself was a filter edit. A lane change, a visibility toggle
	 * or a save must not focus the client combobox: focus opens its list.
	 */
	function boardRebuildFocus(reason) {
		if (reason === 'filter') {
			return { restoreFilter: true, parkFocus: false };
		}
		return { restoreFilter: false, parkFocus: true };
	}

	/**
	 * state: { connected, activeIsInput, activeInList, suppressed }
	 * Open only while the field is still in the document and still owns
	 * focus (or focus is inside the list). A suppressed focus is the
	 * moment just after a choice, which must not reopen the list.
	 */
	function pickerListMayOpen(state) {
		if (!state || state.connected !== true) return false;
		if (state.suppressed === true) return false;
		if (state.activeIsInput === true) return true;
		if (state.activeInList === true) return true;
		return false;
	}

	/** The click a browser fires after dragend is not a press on the client field. */
	function swallowDragClick(armed) {
		return armed === true;
	}

	/**
	 * Where focus goes after a quiet paint.
	 * plan: { restoreFilter, parkFocus } from boardRebuildFocus.
	 * The client field is focused only when this rebuild committed a client.
	 * Clearing (Alle zurücksetzen, the X, a chip, the empty-state clear)
	 * leaves it unfocused, because focus opens the list.
	 */
	function boardPaintFocus(plan, focusId, orgId, comboArmed) {
		if (!plan || plan.restoreFilter !== true) {
			return { park: true, focusId: null };
		}
		if (focusId === 'kzc-bf-orgId') {
			if (comboArmed === true && !!orgId) {
				return { park: false, focusId: 'kzc-bf-orgId' };
			}
			return { park: true, focusId: null };
		}
		if (focusId) return { park: false, focusId: focusId };
		return { park: true, focusId: null };
	}

	root.KzcBoardFilter = {
		boardRebuildFocus: boardRebuildFocus,
		pickerListMayOpen: pickerListMayOpen,
		swallowDragClick: swallowDragClick,
		boardPaintFocus: boardPaintFocus
	};
})(typeof window !== 'undefined' ? window : globalThis);
