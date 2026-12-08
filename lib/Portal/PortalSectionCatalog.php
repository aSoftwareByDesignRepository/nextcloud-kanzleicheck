<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Portal;

/**
 * Sections of the logged-in client portal, in menu order.
 *
 * Tasks is its own section. Settings holds the rest of the old More page
 * (mail-in address, invoices, notifications, devices, sign-out). The id
 * "more" is not a section.
 */
final class PortalSectionCatalog
{
	/**
	 * @var list<array{id:string,label:string,icon:string}>
	 * label is an l10n msgid. icon is an IconCatalog name, except "chat"
	 * which the portal template draws itself (the shared catalog has no bubble).
	 */
	public const SECTIONS = [
		['id' => 'start', 'label' => 'Home', 'icon' => 'home'],
		['id' => 'chat', 'label' => 'Chat', 'icon' => 'chat'],
		['id' => 'docs', 'label' => 'Documents', 'icon' => 'file-text'],
		['id' => 'tasks', 'label' => 'Tasks', 'icon' => 'clipboard-list'],
		['id' => 'settings', 'label' => 'Settings', 'icon' => 'settings'],
	];

	/** @return list<array{id:string,label:string,icon:string}> */
	public static function sections(): array
	{
		return self::SECTIONS;
	}

	/** @return list<string> */
	public static function ids(): array
	{
		$ids = [];
		foreach (self::SECTIONS as $section) {
			$ids[] = $section['id'];
		}
		return $ids;
	}
}
