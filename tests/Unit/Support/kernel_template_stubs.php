<?php

declare(strict_types=1);

/**
 * App-owned Nextcloud kernel template helpers for standalone template tests.
 *
 * The generated support-us template_stubs.php must stay byte-identical to the
 * shared pack donor. Approval-proof print templates additionally exercise the
 * kernel-style e()/style() helpers, so those app-level stubs live here rather
 * than in the synced generated file.
 */

require_once __DIR__ . '/template_stubs.php';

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
