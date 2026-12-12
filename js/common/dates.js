(function () {
	'use strict';

	/**
	 * KanzleiCheckDates — thin adapter over the synced canonical module
	 * (js/common/check-dates.js → window.CheckDates).
	 *
	 * naive datetime contract: 'local' — PHP writers emit naive wall time
	 * (e.g. (new DateTimeImmutable())->format('Y-m-d H:i') in
	 * CompanionController), matching the ticketcheck/budgetcheck pin.
	 * Date-only values ('Y-m-d' due dates/deadlines) are zoneless calendar
	 * days handled by the shared noon-UTC anchor either way.
	 */

	const D = window.CheckDates.create({
		prefix: 'kzc',
		naiveMode: 'local',
		displayDateStyle: 'medium',
		attrs: {
			locale: 'data-locale',
			language: 'data-language',
			timezone: 'data-kzc-timezone',
			firstDay: 'data-first-day-of-week',
		},
	});

	function tr(text) {
		return typeof t === 'function' ? t('kanzleicheck', text) : text;
	}

	function applyLocaleToTemporalInputs(root, options) {
		return D.applyLocaleToTemporalInputs(root, Object.assign({
			pickerLabel: tr('Choose date'),
		}, options || {}));
	}

	function repaintTemporalChrome(root) {
		return D.repaintTemporalChrome(root, { pickerLabel: tr('Choose date') });
	}

	window.KanzleiCheckDates = {
		applyLocaleToTemporalInputs,
		repaintTemporalChrome,
		formatDisplayDate: D.formatDisplayDate,
		formatDisplayDateTime: D.formatDisplayDateTime,
		formatWeekday: D.formatWeekday,
		todayIsoDate: D.todayIsoDate,
		parseDisplayDateToIso: D.parseDisplayDateToIso,
		dateInputPlaceholder: D.dateInputPlaceholder,
	};
})();
