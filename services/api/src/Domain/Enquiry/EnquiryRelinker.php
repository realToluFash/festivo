<?php

declare(strict_types=1);

namespace App\Domain\Enquiry;

use App\Audit\Auditor;
use App\Domain\Enquiry\Model\RestoredEnquiry;
use App\Domain\Event\Interfaces\EventRestoredInterface;
use App\Entity\Enquiry;
use App\Entity\Event;
use App\Enum\Actor;
use App\Enum\EnquiryStatus;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Str;
use Psr\Clock\ClockInterface;

/** Support's restore of an event made from an enquiry (sc-161250): the enquiry Won and linked again, as the deletion found it, unless a person moved it on since. */
final readonly class EnquiryRelinker implements EventRestoredInterface
{
    public const string EVENT_RESTORED = 'enquiry.event_restored';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private ClockInterface $clock,
    ) {
    }

    /** Inside the restore's transaction: Won and linked again while it is Open and has made no other event; otherwise left as it is. */
    public function restored(Event $event, string $agent): ?string
    {
        return $this->relink($event, $agent)->line();
    }

    private function relink(Event $event, string $agent): RestoredEnquiry
    {
        $enquiryId = $event->getMadeFromEnquiryId();

        if (null === $enquiryId) {
            return RestoredEnquiry::None;
        }

        $enquiry = $this->entityManager->find(Enquiry::class, $enquiryId, LockMode::PESSIMISTIC_WRITE);

        if (null === $enquiry || null !== $enquiry->getErasedAt()) {
            return RestoredEnquiry::Deleted;
        }

        if (EnquiryStatus::Lost === $enquiry->getStatus()) {
            return RestoredEnquiry::Lost;
        }

        if (EnquiryStatus::Open !== $enquiry->getStatus() || $this->madeAnotherEvent($enquiry, $event)) {
            return RestoredEnquiry::OtherEvent;
        }

        $now = $this->clock->now();
        $enquiry->setStatus(EnquiryStatus::Won);
        $enquiry->setEvent($event);
        $enquiry->setEventDeletedAt(null);
        $enquiry->setClosedAt($now);
        $enquiry->setChangedAt($now);
        $this->auditor->record(self::EVENT_RESTORED, 'Enquiry', $enquiry->getId(), Actor::Agent, null, Str\trim($agent), [
            'status' => [EnquiryStatus::Open->value, EnquiryStatus::Won->value],
            'event' => [null, $event->getId()->toRfc4122()],
        ]);
        $this->entityManager->flush();

        return RestoredEnquiry::Linked;
    }

    /** Deleted ones too: each may yet be restored, and one enquiry makes at most one event. */
    private function madeAnotherEvent(Enquiry $enquiry, Event $event): bool
    {
        return false !== $this->entityManager->getConnection()->fetchOne(
            'SELECT 1 FROM events WHERE made_from_enquiry_id = ? AND id <> ?',
            [$enquiry->getId()->toRfc4122(), $event->getId()->toRfc4122()],
        );
    }
}
