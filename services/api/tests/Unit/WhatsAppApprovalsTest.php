<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Messaging\WhatsApp\WhatsAppApprovals;
use App\Domain\User\Verification\RecordingWhatsAppSender;
use App\Enum\WhatsAppCategory;
use App\Tests\Double\Messaging\ScriptedWhatsAppApprovals;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use RuntimeException;
use Symfony\Component\Clock\MockClock;

final class WhatsAppApprovalsTest extends TestCase
{
    #[Test]
    public function handOverReusesApprovalsPerTemplateForThirtySeconds(): void
    {
        $clock = new MockClock();
        $sender = new RecordingWhatsAppSender();
        $sender->approved = [
            'change_notice' => ['en' => WhatsAppCategory::Utility, 'fr' => WhatsAppCategory::Utility],
            'invitation' => ['en' => WhatsAppCategory::Marketing],
        ];
        $approvals = new WhatsAppApprovals($sender, $clock, new NullLogger());

        self::assertSame(WhatsAppCategory::Utility, $approvals->categoryAtHandOver('change_notice', 'en'));
        $sender->approved['change_notice'] = ['en' => WhatsAppCategory::Marketing];
        $clock->sleep(29);

        self::assertSame(['en' => WhatsAppCategory::Marketing], $approvals->categories('change_notice'));
        self::assertSame(WhatsAppCategory::Utility, $approvals->categoryAtHandOver('change_notice', 'fr'));
        self::assertSame(WhatsAppCategory::Marketing, $approvals->categoryAtHandOver('invitation', 'en'));

        $clock->sleep(1);

        self::assertNull($approvals->categoryAtHandOver('change_notice', 'fr'));
        self::assertSame(WhatsAppCategory::Marketing, $approvals->categoryAtHandOver('change_notice', 'en'));
    }

    #[Test]
    public function handOverRetriesImmediatelyAfterAnApprovalLookupFails(): void
    {
        $sender = new ScriptedWhatsAppApprovals([
            new RuntimeException('The approval lookup timed out.'),
            ['en' => WhatsAppCategory::Utility],
        ]);
        $approvals = new WhatsAppApprovals($sender, new MockClock(), new NullLogger());

        self::assertNull($approvals->categoriesAtHandOver('change_notice'));
        self::assertSame(['en' => WhatsAppCategory::Utility], $approvals->categoriesAtHandOver('change_notice'));
        self::assertSame(['change_notice', 'change_notice'], $sender->reads);
    }

    #[Test]
    public function handOverCachesASuccessfulLookupWithNoApprovedLocales(): void
    {
        $sender = new ScriptedWhatsAppApprovals([[]]);
        $approvals = new WhatsAppApprovals($sender, new MockClock(), new NullLogger());

        self::assertSame([], $approvals->categoriesAtHandOver('invitation'));
        self::assertNull($approvals->categoryAtHandOver('invitation', 'fr'));
        self::assertSame(['invitation'], $sender->reads);
    }
}
