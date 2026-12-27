<?php

declare(strict_types=1);

namespace App\Domain\Staff\Link\Text;

use App\Domain\Messaging\NotificationScheduler;
use App\Entity\StaffLinkText;
use App\Entity\StaffMember;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\StaffLinkTextState;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;

/** Mark as sent, Replace link and removing the person withdraw a text of their link still waiting (sc-77904): it never goes and uses no credits, since none are taken before it is handed over. One already with Twilio is not called back. */
final readonly class StaffLinkTextWithdrawal
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private NotificationScheduler $notificationScheduler,
        private ClockInterface $clock,
    ) {
    }

    /** The caller holds the entry's lock and flushes. */
    public function withdraw(StaffMember $entry): void
    {
        $waiting = $this->entityManager->getConnection()->fetchFirstColumn(
            <<<'SQL'
                SELECT t.id
                FROM staff_link_texts t
                JOIN notification_deliveries d ON d.type = :type AND d.source_id = t.id::text
                WHERE t.staff_member_id = :entry AND t.state = :queued AND d.status = :pending
                SQL,
            [
                'type' => StaffLinkTextNotice::NAME,
                'entry' => $entry->getId()->toRfc4122(),
                'queued' => StaffLinkTextState::Queued->value,
                'pending' => NotificationDeliveryStatus::Pending->value,
            ],
        );

        if ([] === $waiting) {
            return;
        }

        $now = $this->clock->now();

        foreach ($waiting as $id) {
            $this->entityManager->find(StaffLinkText::class, $id)?->settled(StaffLinkTextState::Withdrawn, $now);
        }

        $this->notificationScheduler->cancel(StaffLinkTextNotice::key($entry->getId()));
    }
}
