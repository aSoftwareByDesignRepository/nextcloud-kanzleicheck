<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Service;

/**
 * Industry presets (SPEC §2.7) — configuration only: labels, defaults,
 * reminder defaults and preset template sets. Switching presets never
 * changes stored data, only presentation + defaults for new objects.
 */
class PresetCatalog
{
	public const IDS = ['generic', 'tax_office', 'agency', 'property', 'it_service'];

	/** Presentation labels currently ship only in de/en. The first non-empty
	 * candidate wins; an Accept-Language header uses its primary range. Every
	 * unsupported locale falls back to English instead of leaking German chrome. */
	public function resolveLabelLang(?string ...$candidates): string
	{
		foreach ($candidates as $candidate) {
			$lang = strtolower(trim((string)$candidate));
			if ($lang === '') {
				continue;
			}
			$lang = trim(explode(',', $lang)[0]);
			return str_starts_with($lang, 'de') ? 'de' : 'en';
		}
		return 'de';
	}

	/** @return array{orgLabel:string,orgPerson:string,board:array{new:string,in_progress:string,waiting:string,done:string},urgent:bool,visibility:string} */
	public function get(string $preset, string $lang = 'de'): array
	{
		$map = [
			'generic' => [
				'de' => ['orgLabel' => 'Kunde', 'orgPerson' => 'Kunde', 'board' => ['new' => 'Neu', 'in_progress' => 'In Bearbeitung', 'waiting' => 'Wartet', 'done' => 'Erledigt']],
				'en' => ['orgLabel' => 'Client', 'orgPerson' => 'Client', 'board' => ['new' => 'New', 'in_progress' => 'In progress', 'waiting' => 'Waiting', 'done' => 'Done']],
				'urgent' => true, 'visibility' => 'status',
			],
			'tax_office' => [
				'de' => ['orgLabel' => 'Mandat', 'orgPerson' => 'Mandant', 'board' => ['new' => 'Eingang', 'in_progress' => 'In Bearbeitung', 'waiting' => 'In Abstimmung', 'done' => 'Erledigt']],
				'en' => ['orgLabel' => 'Engagement', 'orgPerson' => 'Client', 'board' => ['new' => 'Inbox', 'in_progress' => 'In progress', 'waiting' => 'Awaiting client', 'done' => 'Done']],
				'urgent' => false, 'visibility' => 'status',
			],
			'agency' => [
				'de' => ['orgLabel' => 'Kunde', 'orgPerson' => 'Kunde', 'board' => ['new' => 'Briefing', 'in_progress' => 'In Arbeit', 'waiting' => 'Abnahme', 'done' => 'Fertig']],
				'en' => ['orgLabel' => 'Client', 'orgPerson' => 'Client', 'board' => ['new' => 'Briefing', 'in_progress' => 'In progress', 'waiting' => 'Review', 'done' => 'Done']],
				'urgent' => true, 'visibility' => 'status',
			],
			'property' => [
				'de' => ['orgLabel' => 'Objekt', 'orgPerson' => 'Eigentümer/Mieter', 'board' => ['new' => 'Gemeldet', 'in_progress' => 'In Bearbeitung', 'waiting' => 'Wartet auf Rückmeldung', 'done' => 'Erledigt']],
				'en' => ['orgLabel' => 'Property', 'orgPerson' => 'Owner/Tenant', 'board' => ['new' => 'Reported', 'in_progress' => 'In progress', 'waiting' => 'Waiting for reply', 'done' => 'Done']],
				'urgent' => true, 'visibility' => 'status',
			],
			'it_service' => [
				'de' => ['orgLabel' => 'Kunde', 'orgPerson' => 'Kunde', 'board' => ['new' => 'Neu', 'in_progress' => 'In Bearbeitung', 'waiting' => 'Wartet auf Kunde', 'done' => 'Gelöst']],
				'en' => ['orgLabel' => 'Client', 'orgPerson' => 'Client', 'board' => ['new' => 'New', 'in_progress' => 'In progress', 'waiting' => 'Waiting for client', 'done' => 'Solved']],
				'urgent' => true, 'visibility' => 'status',
			],
		];
		$p = $map[$preset] ?? $map['generic'];
		$l = is_array($p[$lang] ?? null) ? $p[$lang] : $p['en'];
		return [
			'orgLabel' => $l['orgLabel'],
			'orgPerson' => $l['orgPerson'],
			'board' => $l['board'],
			'urgent' => $p['urgent'],
			'visibility' => $p['visibility'],
		];
	}

	/** Default reminder policy per preset (SPEC US-P22 AC-1). */
	public function defaultReminderPolicy(): string
	{
		return '-3,0,+3x5';
	}

	/**
	 * Preset template sets (US-P22 AC-5) — shipped as editable copies.
	 * @return list<array{name:string,items:list<array{label:string,hint:string,kind:string}>,offsetDays:int,recurrence:string,recurrenceDay:?int}>
	 */
	public function templateSet(string $preset): array
	{
		switch ($preset) {
			case 'tax_office':
				return [
					['name' => 'Buchhaltung monatlich', 'offsetDays' => 10, 'recurrence' => 'monthly', 'recurrenceDay' => 5, 'items' => [
						['label' => 'Kontoauszüge alle Konten', 'hint' => 'PDF-Export aus dem Online-Banking genügt', 'kind' => 'upload'],
						['label' => 'Belege des Monats', 'hint' => '', 'kind' => 'upload'],
						['label' => 'Keine weiteren Belege vorhanden', 'hint' => 'Bitte bestätigen, wenn alles vollständig ist', 'kind' => 'confirm'],
					]],
					['name' => 'Lohndaten monatlich', 'offsetDays' => 5, 'recurrence' => 'monthly', 'recurrenceDay' => 3, 'items' => [
						['label' => 'Veränderungen (Eintritte, Austritte, Stunden)', 'hint' => '', 'kind' => 'upload'],
						['label' => 'Keine Veränderungen', 'hint' => '', 'kind' => 'confirm'],
					]],
					['name' => 'Jahresabschluss', 'offsetDays' => 30, 'recurrence' => 'yearly', 'recurrenceDay' => 15, 'items' => [
						['label' => 'Inventurliste / Anlagenverzeichnis', 'hint' => '', 'kind' => 'upload'],
						['label' => 'Offene Forderungen und Verbindlichkeiten', 'hint' => '', 'kind' => 'upload'],
					]],
					['name' => 'Einkommensteuer privat', 'offsetDays' => 21, 'recurrence' => 'yearly', 'recurrenceDay' => 28, 'items' => [
						['label' => 'Belege Werbungskosten und Sonderausgaben', 'hint' => '', 'kind' => 'upload'],
						['label' => 'Fragebogen Änderungen', 'hint' => '', 'kind' => 'confirm'],
					]],
				];
			case 'agency':
				return [
					['name' => 'Briefing-Unterlagen', 'offsetDays' => 7, 'recurrence' => 'none', 'recurrenceDay' => null, 'items' => [
						['label' => 'Logo und Markenvorgaben', 'hint' => '', 'kind' => 'upload'],
						['label' => 'Inhalte / Texte', 'hint' => '', 'kind' => 'upload'],
					]],
					['name' => 'Abnahme', 'offsetDays' => 7, 'recurrence' => 'none', 'recurrenceDay' => null, 'items' => [
						['label' => 'Feedback zur Entwurfsrunde', 'hint' => '', 'kind' => 'confirm'],
					]],
				];
			case 'property':
				return [
					['name' => 'Jahresabrechnung Belege', 'offsetDays' => 30, 'recurrence' => 'yearly', 'recurrenceDay' => 31, 'items' => [
						['label' => 'Rechnungen und Belege', 'hint' => '', 'kind' => 'upload'],
						['label' => 'Zählerstände', 'hint' => '', 'kind' => 'upload'],
					]],
				];
			case 'it_service':
				return [
					['name' => 'Onboarding-Zugänge', 'offsetDays' => 5, 'recurrence' => 'none', 'recurrenceDay' => null, 'items' => [
						['label' => 'Zugangsdaten / VPN-Profile', 'hint' => '', 'kind' => 'upload'],
						['label' => 'Geräteliste', 'hint' => '', 'kind' => 'upload'],
					]],
					['name' => 'Abnahme', 'offsetDays' => 7, 'recurrence' => 'none', 'recurrenceDay' => null, 'items' => [
						['label' => 'Abnahme der Leistung', 'hint' => '', 'kind' => 'confirm'],
					]],
				];
		}
		return [];
	}

	/**
	 * Folder skeleton per preset (folder-tree spec FM-06): one published-
	 * root-relative path per line, {year}/{year-1}/{year+1} tokens allowed.
	 * Industry content lives ONLY here as data (NN-FT07) — the engine never
	 * contains it. Every preset ships a suggestion so a fresh install can
	 * see the feature in one click; the admin edits or clears it freely.
	 * @return list<string>
	 */
	public function folderTemplate(string $preset): array
	{
		switch ($preset) {
			case 'generic':
				return ['01_Eingänge', '02_Dokumente {year}', '03_Verträge', '04_Ablage'];
			case 'agency':
				return ['01_Briefings', '02_Entwürfe', '03_Freigaben', '04_Referenzen'];
			case 'property':
				return ['01_Eingänge', '02_Abrechnungen {year}', '03_Verträge', '04_Protokolle'];
			case 'it_service':
				return ['01_Eingänge', '02_Onboarding', '03_Dokumentation', '04_Abnahmen {year}'];
			case 'tax_office':
				break;
			default:
				return [];
		}
		$months = ['01_Januar', '02_Februar', '03_März', '04_April', '05_Mai', '06_Juni',
			'07_Juli', '08_August', '09_September', '10_Oktober', '11_November', '12_Dezember'];
		// One source for both year branches (spec: never hand-type the 20
		// lines twice).
		$yearBranch = static function (string $token) use ($months): array {
			$root = '02_Buchhaltung ' . $token;
			$lines = [$root];
			foreach (['00_Finanzberichte', '00_Jahresabschluss', '01_Eingangsrechnungen',
					'02_Ausgangsrechnungen', '03_Gesellschafter-Verrechnung', '04_Kontoauszüge'] as $child) {
				$lines[] = $root . '/' . $child;
			}
			$lines[] = $root . '/05_Löhne';
			foreach ($months as $m) {
				$lines[] = $root . '/05_Löhne/' . $m;
			}
			return $lines;
		};
		return array_merge([
			'00_Inbox',
			'00_Inbox/00_Briefe',
			'00_Inbox/01_Eingangsrechnungen',
			'00_Inbox/02_Ausgangsrechnungen',
			'00_Inbox/03_Gesellschafter-Verrechnung',
			'00_Inbox/04_Kontoauszüge',
			'01_Wichtige Dokumente',
			'01_Wichtige Dokumente/01_Gesellschaftsdokumente',
			'01_Wichtige Dokumente/02_Behörden u Steuern',
			'01_Wichtige Dokumente/02_Behörden u Steuern/01_Gründungsdokumente',
			'01_Wichtige Dokumente/02_Behörden u Steuern/02_Ertragssteuern',
			'01_Wichtige Dokumente/02_Behörden u Steuern/03_Gewerbesteuer',
			'01_Wichtige Dokumente/02_Behörden u Steuern/04_Umsatzsteuer',
			'01_Wichtige Dokumente/03_Verträge',
		], $yearBranch('{year}'), $yearBranch('{year-1}'));
	}

	/**
	 * FM-10 companion to folderTemplate(): the paths a preset suggests as
	 * client-writable (read & write mounts). Every entry must resolve inside
	 * that preset's folderTemplate() — a writable path without a folder is
	 * skipped by the engine anyway (flagSkipped).
	 * @return list<string>
	 */
	public function writableTemplate(string $preset): array
	{
		return match ($preset) {
			'tax_office' => ['00_Inbox'],
			'agency' => ['01_Briefings'],
			'generic', 'property', 'it_service' => ['01_Eingänge'],
			default => [],
		};
	}
}
