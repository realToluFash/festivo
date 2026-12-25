<?php

declare(strict_types=1);

namespace App\Domain\Staff\Link\Text;

use App\Domain\Messaging\Interfaces\NumberTextsInterface;
use App\Domain\Staff\Briefing\Briefings;
use App\Domain\Staff\StaffRosterPublisher;
use App\Entity\Event;
use App\Entity\StaffLinkText;
use App\Entity\StaffMember;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\StaffLinkStatus;
use App\Enum\StaffLinkTextState;
use Closure;
use DateTimeImmutable;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\AutowireServiceClosure;

/**
 * How a text of a person's own link ends (sc-77904). Twilio's `sent` makes the row Link sent, by whoever pressed, unless it already went further, and a briefing text's records the briefing as Mark as sent does (sc-95657). Its `undelivered` or `failed` afterwards puts back what the row read before, while nothing has moved it since, so Text links to {n} counts them again (Decided, 20 Nov, 2). A text withdrawn, too late or refused before Twilio took it never moved the row; a briefing text the event's end stopped is too late however the worker ended it.
 */
final readonly class StaffLinkTextOutcomes implements NumberTextsInterface
{
    /** @param Closure(): Briefings $briefings a closure, since the briefing reaches the scheduler, which lists this notice */
    public function __construct(
        private EntityManagerInterface $entityManager,
        private StaffRosterPublisher $staffRosterPublisher,
        #[AutowireServiceClosure(Briefings::class)]
        private Closure $briefings,
        private ClockInterface $clock,
    ) {
    }

    /** The worker finished its delivery: Sent waits for Twilio's report, a refusal is a text not delivered, and anything else never went. */
    public function handedOver(StaffLinkText $text, NotificationDeliveryStatus $status): void
    {
        if (NotificationDeliveryStatus::Sent === $status || StaffLinkTextState::Queued !== $text->getState()) {
            return;
        }

        $text->settled(match (true) {
            NotificationDeliveryStatus::Failed === $status => StaffLinkTextState::NotDelivered,
            $text->isBriefing() && (NotificationDeliveryStatus::TooLate === $status || NotificationDeliveryStatus::Cancelled === $status) => StaffLinkTextState::TooLate,
            default => StaffLinkTextState::NotSent,
        }, $this->clock->now());
        $this->entityManager->flush();
        $this->staffRosterPublisher->publish($text->getStaffMember()->getEvent());
    }

    public function stopped(string $number, ?DateTimeImmutable $at = null): void
    {
    }

    /** `delivered` stands in for a `sent` Twilio did not send first; both are left for the outbox to record too. */
    public function smsReported(string $sid, string $status): bool
    {
        $arrived = Iter\contains(['sent', 'delivered'], $status);

        if (('' === $sid) || (!$arrived && !Iter\contains(['undelivered', 'failed'], $status))) {
            return false;
        }

        $id = $this->entityManager->getConnection()->fetchOne(
            'SELECT source_id FROM notification_deliveries WHERE provider_message_id = :sid AND type = :type',
            ['sid' => $sid, 'type' => StaffLinkTextNotice::NAME],
        );

        if (false === $id) {
            return false;
        }

        $moved = $this->entityManager->wrapInTransaction(function () use ($id, $arrived): ?Event {
            $text = $this->entityManager->find(StaffLinkText::class, Type\string()->coerce($id));

            if (null === $text) {
                return null;
            }

            $entry = $text->getStaffMember();
            $this->entityManager->refresh($entry, LockMode::PESSIMISTIC_WRITE);
            $this->entityManager->refresh($text);

            $moved = $arrived ? $this->arrived($text, $entry) : $this->notDelivered($text, $entry);

            return $moved ? $entry->getEvent() : null;
        });

        if (null !== $moved) {
            $this->staffRosterPublisher->publish($moved);
        }

        return false;
    }

    private function arrived(StaffLinkText $text, StaffMember $entry): bool
    {
        if (StaffLinkTextState::Queued !== $text->getState()) {
            return false;
        }

        $now = $this->clock->now();
        $text->settled(StaffLinkTextState::Sent, $now);

        if (!$entry->getLinkStatus()->delivered()) {
            $text->movedFrom($entry->getLinkStatus(), $entry->getLinkBy(), $entry->getLinkAt());
            $entry->linkMoved(StaffLinkStatus::Sent, $text->getSentBy(), $now);
        }

        if ($text->isBriefing()) {
            ($this->briefings)()->handedOut($entry);
        }

        $this->entityManager->flush();

        return true;
    }

    private function notDelivered(StaffLinkText $text, StaffMember $entry): bool
    {
        $state = $text->getState();

        if (StaffLinkTextState::Queued !== $state && StaffLinkTextState::Sent !== $state) {
            return false;
        }

        $sentAt = $text->getSettledAt();
        $stillTheText = StaffLinkTextState::Sent === $state
            && null !== $text->getBeforeStatus()
            && StaffLinkStatus::Sent === $entry->getLinkStatus()
            && null !== $sentAt
            && $entry->getLinkAt()?->getTimestamp() === $sentAt->getTimestamp();

        if ($stillTheText) {
            $entry->linkMoved($text->getBeforeStatus() ?? StaffLinkStatus::None, $text->getBeforeBy(), $text->getBeforeAt());
        }

        $text->settled(StaffLinkTextState::NotDelivered, $this->clock->now());
        $this->entityManager->flush();

        return true;
    }
}
