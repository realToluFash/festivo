<?php

declare(strict_types=1);

namespace App\Domain\Staff\Link\Text;

use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\Trigger;
use App\Domain\Messaging\Sms\FirstTexts;
use App\Domain\Messaging\Sms\SmsMeteredUse;
use App\Domain\Messaging\Sms\SmsSegmentCounter;
use App\Domain\Messaging\Sms\StaffStopLinks;
use App\Domain\Staff\Link\StaffLinkIssuer;
use App\Domain\Staff\Link\StaffLinks;
use App\Entity\StaffLinkText;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\NotificationHold;
use App\Enum\NotificationPriority;
use App\Enum\PriceGap;
use App\Enum\ScheduledNotificationStatus;
use App\Enum\StaffLinkTextState;
use App\Http\Exception\ApiException;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Json;
use Psl\Str;
use Psr\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** A text goes no later than the end of the person's link window, which is never past the event's end. */
final readonly class StaffTextQueue
{
    private const int TOKEN_LENGTH = 22;

    public function __construct(
        private EntityManagerInterface $entityManager,
        private StaffLinks $staffLinks,
        private StaffLinkTextWording $staffLinkTextWording,
        private StaffTextNight $staffTextNight,
        private FirstTexts $firstTexts,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
    }

    /**
     * The caller holds the entry's lock and flushes.
     *
     * @param array<string, int> $rates credits per segment the check showed, by country, which it is held at (sc-148721)
     * @param ?PriceGap          $gap   why it has no price to send at: recorded as not delivered at once, and never handed to the worker
     *
     * @return array{0: 'sending'|'held'|'waits'|'unpriced', 1: ?string} how it started, and the time of day it waits until, their time
     */
    public function queue(StaffMember $entry, User $by, bool $covered, bool $briefing = false, array $rates = [], ?PriceGap $gap = null): array
    {
        $now = $this->clock->now();
        $event = $entry->getEvent();
        $number = $entry->getMobile() ?? throw new ApiException(ErrorCode::Conflict, $this->translator->trans('staff.link_needs_mobile'));
        $text = new StaffLinkText($entry, $by, $now, $briefing);

        if (null !== $gap) {
            $text->settled(StaffLinkTextState::NotDelivered, $now);
        }

        $this->entityManager->persist($text);
        $this->entityManager->flush();

        $release = $covered && null === $gap ? $this->staffTextNight->releaseAt($entry, $number, $now) : null;
        $connection = $this->entityManager->getConnection();
        $scheduled = Uuid::v7()->toRfc4122();
        $source = $text->getId()->toRfc4122();
        $times = ['due_at' => Types::DATETIME_IMMUTABLE, 'created_at' => Types::DATETIME_IMMUTABLE, 'finished_at' => Types::DATETIME_IMMUTABLE, 'next_attempt_at' => Types::DATETIME_IMMUTABLE, 'send_by' => Types::DATETIME_IMMUTABLE];

        $connection->insert('scheduled_notifications', [
            'id' => $scheduled,
            'type' => StaffLinkTextNotice::NAME,
            'cancellation_key' => StaffLinkTextNotice::key($entry->getId()),
            'source_id' => $source,
            'event_id' => $event->getId()->toRfc4122(),
            'organisation_id' => $event->getOrganisation()->getId()->toRfc4122(),
            'trigger' => Json\encode(Trigger::at($now)->toArray()),
            'due_at' => $now,
            'audience' => Json\encode(Audience::person($entry->getId(), $number, $event->getOrganisation()->getLocale())->toArray()),
            'payload' => Json\encode(['textId' => $source, ...SmsMeteredUse::payload($rates)]),
            'priority' => NotificationPriority::Normal->value,
            'status' => ScheduledNotificationStatus::FannedOut->value,
            'created_at' => $now,
            'finished_at' => $now,
        ], $times);

        $connection->insert('notification_deliveries', [
            'id' => Uuid::v7()->toRfc4122(),
            'scheduled_notification_id' => $scheduled,
            'event_id' => $event->getId()->toRfc4122(),
            'type' => StaffLinkTextNotice::NAME,
            'source_id' => $source,
            'recipient_kind' => NotificationAudienceKind::Person->value,
            'recipient_id' => $entry->getId()->toRfc4122(),
            'channel' => NotificationChannel::Sms->value,
            'priority' => NotificationPriority::Normal->value,
            'status' => (null === $gap ? NotificationDeliveryStatus::Pending : NotificationDeliveryStatus::Failed)->value,
            'not_sent_reason' => $gap?->notSent()->value,
            'held' => $covered ? null : NotificationHold::Credits->value,
            'waited_for_credits' => !$covered,
            'address' => $number,
            'due_at' => $now,
            'next_attempt_at' => $release ?? $now,
            'send_by' => $this->staffLinks->window($entry)->until,
            'attempts' => 0,
            'created_at' => $now,
            'finished_at' => null === $gap ? null : $now,
        ], [...$times, 'waited_for_credits' => Types::BOOLEAN]);

        return match (true) {
            null !== $gap => ['unpriced', null],
            !$covered => ['held', null],
            null !== $release => ['waits', StaffTextNight::theirTime($release, $number, $event->getTimeZone())],
            default => ['sending', null],
        };
    }

    /** @param array<string, int> $rates credits per segment a check showed, by country */
    public function use(StaffMember $entry, bool $briefing = false, array $rates = []): ?MeteredUse
    {
        $number = $entry->getMobile();

        if (null === $number) {
            return null;
        }

        $event = $entry->getEvent();
        $organisation = $event->getOrganisation();
        $first = $this->firstTexts->isFirst($organisation->getId(), $number);
        $link = $this->webOrigin . StaffLinkIssuer::PATH . Str\repeat('x', self::TOKEN_LENGTH);
        $text = $this->staffLinkTextWording->text($event->getName(), $organisation->getName(), $link, $number, $organisation->getLocale(), $first, StaffStopLinks::standIn($this->webOrigin), $briefing);

        return SmsMeteredUse::of($number, SmsSegmentCounter::count($text)->parts, checkedRates: $rates);
    }

    /**
     * @param list<?MeteredUse> $uses
     * @param list<bool>        $forecast the meter's answer for the uses that are not null, in order
     *
     * @return list<bool> whether each use is paid, a text with no number counting as paid
     */
    public static function covered(array $uses, array $forecast): array
    {
        $covered = [];
        $next = 0;

        foreach ($uses as $use) {
            $covered[] = null === $use || ($forecast[$next++] ?? true);
        }

        return $covered;
    }

    /**
     * @param list<?MeteredUse>    $uses
     * @param array<int, PriceGap> $forecast the meter's answer for the uses that are not null, by their place among them
     *
     * @return array<int, PriceGap> the uses with no price to send at, by their place in the list
     */
    public static function unpriced(array $uses, array $forecast): array
    {
        $unpriced = [];
        $next = 0;

        foreach ($uses as $place => $use) {
            $gap = null === $use ? null : $forecast[$next++] ?? null;

            if (null !== $gap) {
                $unpriced[$place] = $gap;
            }
        }

        return $unpriced;
    }
}
