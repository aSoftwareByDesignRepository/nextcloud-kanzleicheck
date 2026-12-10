<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Controller\UlinkController;
use OCA\KanzleiCheck\Db\Org;
use OCA\KanzleiCheck\Db\UploadLink;
use OCA\KanzleiCheck\Db\UploadLinkMapper;
use OCA\KanzleiCheck\Exception\ApiException;
use OCA\KanzleiCheck\Service\DocumentService;
use OCA\KanzleiCheck\Service\UploadLinkService;
use OCA\KanzleiCheck\Service\UploadService;
use OCP\IRequest;
use PHPUnit\Framework\TestCase;

final class UlinkControllerTest extends TestCase {
	public function testBlockedUploadDoesNotConsumeLinkQuota(): void {
		$tmp = tempnam(sys_get_temp_dir(), 'kzc-ulink-');
		$this->assertIsString($tmp);
		file_put_contents($tmp, "MZ"); // blocked executable signature/content not needed; validateFile will throw

		$link = new UploadLink();
		$link->setId(7);
		$link->setOrgId(5);
		$link->setLabel('Tax docs');
		$link->setMaxBytes(1024 * 1024);
		$link->setUsedBytes(0);
		$link->setMaxFiles(10);
		$link->setUsedFiles(0);

		$org = new Org();
		$org->setId(5);
		$org->setName('Acme');
		$org->setState('active');

		$request = $this->createMock(IRequest::class);
		$request->method('getUploadedFile')->with('file')->willReturn([
			'name' => 'evil.exe',
			'tmp_name' => $tmp,
			'error' => UPLOAD_ERR_OK,
			'size' => filesize($tmp),
		]);

		$links = $this->createMock(UploadLinkService::class);
		$links->method('resolve')->with('tok')->willReturn($link);
		$links->expects($this->never())->method('claimSlot');
		$links->expects($this->never())->method('refundSlot');

		$uploads = $this->createMock(UploadService::class);
		$uploads->method('maxBytes')->willReturn(1024 * 1024);
		$uploads->expects($this->once())->method('validateFile')
			->with($tmp, 'evil.exe', $this->anything())
			->willThrowException(new ApiException(415, 'FILE_TYPE_BLOCKED', 'file type blocked'));

		$docs = $this->createMock(DocumentService::class);
		$docs->method('rootHealthy')->willReturn(true);

		$orgs = $this->createMock(\OCA\KanzleiCheck\Db\OrgMapper::class);
		$orgs->method('find')->with(5)->willReturn($org);

		$controller = new UlinkController('kanzleicheck', $request, $links, $uploads, $docs, $orgs);

		try {
			$controller->upload('tok');
			$this->fail('expected FILE_TYPE_BLOCKED');
		} catch (ApiException $e) {
			$this->assertSame('FILE_TYPE_BLOCKED', $e->getErrorCode());
		} finally {
			@unlink($tmp);
		}
	}
}
