<?php

declare(strict_types=1);

/**
 * Minimal template helpers for Support & Us render tests (no Nextcloud kernel).
 */

if (!function_exists('p')) {
	/**
	 * @param mixed $text
	 */
	function p($text): void {
		echo htmlspecialchars((string)$text, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
	}
}

if (!function_exists('print_unescaped')) {
	/**
	 * Trusted-markup escape hatch used for IconCatalog SVG output — mirrors
	 * Nextcloud's print_unescaped() which echoes without escaping.
	 * @param mixed $text
	 */
	function print_unescaped($text): void {
		echo (string)$text;
	}
}

if (!function_exists('e')) {
	/**
	 * Escape-and-return helper used by print templates.
	 * @param mixed $text
	 */
	function e($text): string {
		return htmlspecialchars((string)$text, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
	}
}

if (!function_exists('style')) {
	/**
	 * No-op stylesheet registration outside the Nextcloud kernel.
	 * @param mixed ...$args
	 */
	function style(...$args): void {
	}
}
