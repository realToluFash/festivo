<?php

declare(strict_types=1);

namespace App\Domain\Staff\ShiftNotice;

use App\Domain\Messaging\Interfaces\NumberTextsInterface;
use App\Domain\Staff\Briefing\BriefingPrinter;
use App\Domain\Staff\StaffRosterPublisher;
use App\Entity\ShiftText;
use App\Entity\StaffMember;
use App\Enum\DeliveryNotSentReason;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\ShiftTextState;
use App\Enum\SmsFailureReason;
use DateTimeImmutable;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/**
 * How a shift notice by text ends (sc-96965). A change notice Handed to Twilio, it is recorded with what it told the person; Twilio's `sent` makes that what they were last told, so Changed since sent clears and the row reads Told, by text. Its `undelivered` or `failed`, then or before, makes the row Not delivered and puts back what they had been told, so their next notice carries this change too. Nothing is sent again by itself. One refused before Twilio took it, or with no credits left, is Not delivered at once. A call-off or **End now** by text is followed the same way: handed over it leaves the row as it was, Twilio's `sent` settles what the person was told and reads Told, and its `undelivered` or `failed` reads Not delivered. The reminder tells nothing the row keeps either, so only its want of credits or of a price is recorded, for the row's Not delivered.
 */
final readonly class ShiftTextOutcomes implements NumberTextsInterface
{
    public const string NO_CREDITS = 'no_credits';

    /** Why one never reached Twilio, each recorded on the row as it is (sc-148721). */
    public const array NEVER_HANDED_OVER = [DeliveryNotSentReason::NoCredits->value, DeliveryNotSentReason::NoCountryPrice->value, DeliveryNotSentReason::NoReasonGiven->value];

    public function __construct(
        private EntityManagerInterface $entityManager,
        private ShiftSnapshots $shiftSnapshots,
        private BriefingPrinter $briefingPrinter,
        private StaffRosterPublisher $staffRosterPublisher,
        private ClockInterface $clock,
    ) {
    }

    /** The worker finished the person's shift notice of that type by text. The caller publishes the roster. */
    public function finished(StaffMember $entry, NotificationDeliveryStatus $status, string $type = ShiftChangeNotice::NAME): void
    {
        $change = ShiftChangeNotice::NAME === $type;
        $followed = $change || ShiftConcludedNotice::NAME === $type;

        if (NotificationDeliveryStatus::Failed !== $status && (!$followed || NotificationDeliveryStatus::Sent !== $status)) {
            return;
        }

        $delivery = $this->entityManager->getConnection()->fetchAssociative(
            <<<'SQL'
                SELECT d.id, d.not_sent_reason, d.provider_code
                FROM notification_deliveries d
                LEFT JOIN shift_texts t ON t.delivery_id = d.id
                WHERE d.type = :type AND d.recipient_id = :entry AND d.channel = :sms AND d.status = :status AND t.id IS NULL
                ORDER BY d.finished_at DESC, d.id DESC
                LIMIT 1
                SQL,
            ['type' => $type, 'entry' => $entry->getId()->toRfc4122(), 'sms' => NotificationChannel::Sms->value, 'status' => $status->value],
        );

        if (false === $delivery) {
            return;
        }

        $id = Type\string()->coerce($delivery['id']);
        $now = $this->clock->now();
        $notSent = Type\nullable(Type\string())->coerce($delivery['not_sent_reason']);
        $code = Type\nullable(Type\string())->coerce($delivery['provider_code']);

        $text = match (true) {
            null !== $notSent && Iter\contains(self::NEVER_HANDED_OVER, $notSent) => ShiftText::notSent($entry, Uuid::fromString($id), $now, $notSent, null),
            !$followed => null,
            NotificationDeliveryStatus::Sent === $status => ShiftText::handedOver(
                $entry,
                Uuid::fromString($id),
                $now,
                $entry->getTold(),
                $entry->getBriefPrint(),
                $this->shiftSnapshots->of($entry)->toArray(),
                $this->briefingPrinter->printOf($entry),
            ),
            DeliveryNotSentReason::OptedOut->value === $notSent => null,
            default => ShiftText::notSent($entry, Uuid::fromString($id), $now, SmsFailureReason::fromCode($code)->value, $code),
        };

        if (null !== $text) {
            $this->entityManager->persist($text);
            $this->entityManager->flush();
        }
    }

    public function stopped(string $number, ?DateTimeImmutable $at = null): void
    {
    }

    /** `delivered` stands in for a `sent` Twilio did not send first; both are left for the outbox to record too, the error code with them. */
    public function smsReported(string $sid, string $status): bool
    {
        $arrived = Iter\contains(['sent', 'delivered'], $status);

        if ('' === $sid || (!$arrived && !Iter\contains(['undelivered', 'failed'], $status))) {
            return false;
        }

        $delivery = $this->entityManager->getConnection()->fetchOne(
            'SELECT id FROM notification_deliveries WHERE provider_message_id = :sid AND type IN (:types)',
            ['sid' => $sid, 'types' => [ShiftChangeNotice::NAME, ShiftConcludedNotice::NAME]],
            ['types' => ArrayParameterType::STRING],
        );

        if (false === $delivery) {
            return false;
        }

        $moved = $this->entityManager->wrapInTransaction(function () use ($delivery, $arrived): ?StaffMember {
            $text = $this->entityManager->getRepository(ShiftText::class)->findOneBy(['deliveryId' => Type\string()->coerce($delivery)]);

            if (null === $text) {
                return null;
            }

            $entry = $text->getStaffMember();
            $this->entityManager->refresh($entry, LockMode::PESSIMISTIC_WRITE);
            $this->entityManager->refresh($text);

            $moved = $arrived ? $this->arrived($text, $entry) : $this->notDelivered($text, $entry);

            return $moved ? $entry : null;
        });

        if (null !== $moved) {
            $this->staffRosterPublisher->publish($moved->getEvent());
        }

        return false;
    }

    private function arrived(ShiftText $text, StaffMember $entry): bool
    {
        if (ShiftTextState::HandedOver !== $text->getState()) {
            return false;
        }

        if (null !== $text->getToldAfter()) {
            $entry->told($text->getToldAfter());
            $entry->setBrief($entry->getBriefStatus(), $text->getPrintAfter());
        }

        $text->sent($this->clock->now());
        $this->entityManager->flush();

        return true;
    }

    /** What they had been told goes back only while nothing has told them since. */
    private function notDelivered(ShiftText $text, StaffMember $entry): bool
    {
        $state = $text->getState();

        if (ShiftTextState::NotDelivered === $state) {
            return false;
        }

        if (ShiftTextState::Sent === $state && null !== $text->getToldAfter() && Json\encode($entry->getTold()) === Json\encode($text->getToldAfter())) {
            $entry->told($text->getToldBefore());
            $entry->setBrief($entry->getBriefStatus(), $text->getPrintBefore());
        }

        $text->notDelivered($this->clock->now(), SmsFailureReason::NoReasonGiven->value, null);
        $this->entityManager->flush();

        return true;
    }
}
