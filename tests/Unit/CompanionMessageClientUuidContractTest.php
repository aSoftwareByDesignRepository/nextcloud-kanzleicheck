<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit;

use PHPUnit\Framework\TestCase;

/**
 * Offline mutation-freshness contract: the companion reread must expose the
 * idempotency key it stores. Without clientUuid in GET messages, a device
 * whose POST response was lost cannot reconcile its durable server row with
 * the local outbox and keeps painting a false queued/offline copy.
 */
class CompanionMessageClientUuidContractTest extends TestCase
{
	public function testCompanionMessagesExposeStoredClientUuid(): void
	{
		$src = file_get_contents(dirname(__DIR__, 2) . '/lib/Controller/CompanionController.php');
		$this->assertIsString($src);
		$this->assertStringContainsString('public function messages(int $orgId)', $src);
		$this->assertStringContainsString(
			"'clientUuid' => \$m->getClientUuid()",
			$src,
			'GET /companion/v1/orgs/{orgId}/messages must return the stored clientUuid for outbox reconciliation'
		);
	}
}
