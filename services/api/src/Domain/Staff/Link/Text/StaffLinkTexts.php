<?php

declare(strict_types=1);

namespace App\Domain\Staff\Link\Text;

use App\Audit\Auditor;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\Trigger;
use App\Domain\Messaging\Sms\FirstTexts;
use App\Domain\Messaging\Sms\SmsMeteredUse;
use App\Domain\Messaging\Sms\SmsSegmentCounter;
use App\Domain\Messaging\Sms\StaffStopLinks;
use App\Domain\Staff\Link\StaffLinkIssuer;
use App\Domain\Staff\Link\StaffLinks;
use App\Domain\Staff\Link\Text\Model\StaffTextCheck;
use App\Domain\Staff\Link\Text\Model\StaffTextResult;
use App\Domain\Staff\StaffRosterPublisher;
use App\Entity\Event;
use App\Entity\StaffLinkText;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\NotificationHold;
use App\Enum\NotificationPriority;
use App\Enum\ScheduledNotificationStatus;
use App\Enum\StaffLinkStatus;
use App\Http\Exception\ApiException;
use App\Repository\StaffMemberRepository;
use DateTimeImmutable;
use Doctrine\DBAL\LockMode;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Text the link and Text links to {n} (sc-77904): each person's text is queued under their row's lock, so however many presses race nobody is texted twice. */
final readonly class StaffLinkTexts
{
    public const string TEXTED = 'staff.link_texted';

    private const int TOKEN_LENGTH = 22;

    public function __construct(
        private EntityManagerInterface $entityManager,
        private StaffMemberRepository $staffMemberRepository,
        private StaffLinks $staffLinks,
        private StaffLinkTextStates $staffLinkTextStates,
        private StaffLinkTextWording $staffLinkTextWording,
        private StaffTextNight $staffTextNight,
        private StaffTextStops $staffTextStops,
        private FirstTexts $firstTexts,
        private UsageMeter $usageMeter,
        private StaffRosterPublisher $staffRosterPublisher,
        private Auditor $auditor,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
    }

    public function check(Event $event, ?StaffMember $one): StaffTextCheck
    {
        $now = $this->clock->now();
        $staff = $this->staffMemberRepository->findOnEvent($event);
        $stopped = $this->staffTextStops->among($event, $staff);
        $due = null === $one ? $this->owed($staff, $stopped) : [$this->textable($one, $stopped)];
        $uses = Vec\map($due, $this->use(...));
        $forecast = $this->usageMeter->forecast($event->getOrganisation()->getId(), Vec\filter_nulls($uses));
        $quiet = Vec\filter_nulls(Vec\map($due, fn (StaffMember $entry): ?DateTimeImmutable => $this->staffTextNight->releaseAt($entry, $entry->getMobile() ?? '', $now)));

        return new StaffTextCheck(
            people: Iter\count($due),
            noMobile: null === $one ? $this->noMobile($staff) : 0,
            stopped: null === $one ? Iter\count($this->stoppedOwed($staff, $stopped)) : 0,
            messages: Iter\reduce($uses, static fn (int $sum, ?MeteredUse $use): int => $sum + ($use?->quantity ?? 0), 0),
            credits: $forecast->credits,
            creditsAfter: $forecast->creditsAfter,
            waitForCredits: Iter\count(Vec\filter($forecast->covered, static fn (bool $is): bool => !$is)),
            quiet: Iter\count($quiet),
            quietUntil: [] === $quiet ? null : StaffTextNight::theirTime($quiet[0], $due[0]->getMobile() ?? '', $event->getTimeZone()),
        );
    }

    public function textOne(StaffMember $entry, User $by): StaffTextResult
    {
        $event = $entry->getEvent();
        $result = $this->entityManager->wrapInTransaction(function () use ($entry, $by, $event): StaffTextResult {
            $this->entityManager->refresh($entry, LockMode::PESSIMISTIC_WRITE);
            $this->textable($entry, $this->staffTextStops->among($event, [$entry]));

            if ($this->staffLinks->window($entry)->ended) {
                throw new ApiException(ErrorCode::EventConcluded, $this->translator->trans('staff.link_text_too_late'));
            }

            $use = $this->use($entry);
            $covered = null === $use || $this->usageMeter->forecast($event->getOrganisation()->getId(), [$use])->covered[0];
            $result = StaffTextResult::none()->with($this->queue($entry, $by, $covered));
            $this->auditor->record(self::TEXTED, 'StaffMember', $entry->getId(), Actor::User, $by->getId(), $by->getName(), ['texts' => [null, 1]]);
            $this->entityManager->flush();

            return $result;
        });

        $this->staffRosterPublisher->publish($event);

        return $result;
    }

    public function textOwed(Event $event, User $by): StaffTextResult
    {
        $staff = $this->staffMemberRepository->findOnEvent($event);
        $stopped = $this->staffTextStops->among($event, $staff);
        $due = $this->owed($staff, $stopped);
        $uses = Vec\map($due, $this->use(...));
        $covered = Vec\map($uses, static fn (?MeteredUse $use): bool => true);
        $priced = Vec\filter_nulls($uses);
        $forecast = [] === $priced ? [] : $this->usageMeter->forecast($event->getOrganisation()->getId(), $priced)->covered;
        $next = 0;

        foreach ($uses as $index => $use) {
            if (null !== $use) {
                $covered[$index] = $forecast[$next++] ?? true;
            }
        }

        $result = StaffTextResult::none();

        foreach ($due as $index => $entry) {
            $result = $result->with($this->entityManager->wrapInTransaction(function () use ($entry, $by, $covered, $index): ?array {
                $this->entityManager->refresh($entry, LockMode::PESSIMISTIC_WRITE);

                if (!self::owes($entry) || $this->staffLinkTextStates->pending($entry) || $this->staffLinks->window($entry)->ended) {
                    return null;
                }

                $outcome = $this->queue($entry, $by, $covered[$index]);
                $this->entityManager->flush();

                return $outcome;
            }));
        }

        $texted = $result->sending + $result->held + $result->waits;

        if ($texted > 0) {
            $this->auditor->record(self::TEXTED, 'Event', $event->getId(), Actor::User, $by->getId(), $by->getName(), ['texts' => [null, $texted]]);
            $this->entityManager->flush();
        }

        $this->staffRosterPublisher->publish($event);

        return $result->skipping($this->noMobile($staff), Iter\count($this->stoppedOwed($staff, $stopped)));
    }

    /** @return array{0: 'sending'|'held'|'waits', 1: ?string} how it started, and the time of day it waits until, their time */
    private function queue(StaffMember $entry, User $by, bool $covered): array
    {
        $now = $this->clock->now();
        $event = $entry->getEvent();
        $number = $entry->getMobile() ?? throw new ApiException(ErrorCode::Conflict, $this->translator->trans('staff.link_needs_mobile'));
        $text = new StaffLinkText($entry, $by, $now);
        $this->entityManager->persist($text);
        $this->entityManager->flush();

        $release = $covered ? $this->staffTextNight->releaseAt($entry, $number, $now) : null;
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
            'payload' => Json\encode(['textId' => $source]),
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
            'status' => NotificationDeliveryStatus::Pending->value,
            'held' => $covered ? null : NotificationHold::Credits->value,
            'address' => $number,
            'due_at' => $now,
            'next_attempt_at' => $release ?? $now,
            'send_by' => $this->staffLinks->window($entry)->until,
            'attempts' => 0,
            'created_at' => $now,
        ], $times);

        return match (true) {
            !$covered => ['held', null],
            null !== $release => ['waits', StaffTextNight::theirTime($release, $number, $event->getTimeZone())],
            default => ['sending', null],
        };
    }

    private function use(StaffMember $entry): ?MeteredUse
    {
        $number = $entry->getMobile();

        if (null === $number) {
            return null;
        }

        $event = $entry->getEvent();
        $organisation = $event->getOrganisation();
        $first = $this->firstTexts->isFirst($organisation->getId(), $number, StaffLinkTextNotice::NAME, null, $entry->getId());
        $link = $this->webOrigin . StaffLinkIssuer::PATH . Str\repeat('x', self::TOKEN_LENGTH);
        $text = $this->staffLinkTextWording->text($event->getName(), $organisation->getName(), $link, $number, $organisation->getLocale(), $first, StaffStopLinks::standIn($this->webOrigin));

        return SmsMeteredUse::of($number, SmsSegmentCounter::count($text)->parts);
    }

    /** @param array<string, true> $stopped */
    private function textable(StaffMember $entry, array $stopped): StaffMember
    {
        $refusal = match (true) {
            null === $entry->getMobile() || null !== $entry->getContactsErasedAt() => 'staff.link_needs_mobile',
            isset($stopped[$entry->getId()->toRfc4122()]) => 'staff.link_text_stopped',
            $this->staffLinkTextStates->pending($entry) => 'staff.link_text_pending',
            default => null,
        };

        return null === $refusal ? $entry : throw new ApiException(ErrorCode::Conflict, $this->translator->trans($refusal));
    }

    /**
     * @param list<StaffMember>   $staff
     * @param array<string, true> $stopped
     *
     * @return list<StaffMember>
     */
    private function owed(array $staff, array $stopped): array
    {
        $pending = $this->staffLinkTextStates->pendingAmong($staff);

        return Vec\values(Vec\filter($staff, fn (StaffMember $entry): bool => self::owes($entry)
            && !isset($stopped[$entry->getId()->toRfc4122()])
            && !isset($pending[$entry->getId()->toRfc4122()])
            && !$this->staffLinks->window($entry)->ended));
    }

    private static function owes(StaffMember $entry): bool
    {
        return null !== $entry->getMobile() && null === $entry->getContactsErasedAt() && !$entry->getLinkStatus()->delivered();
    }

    /** @param list<StaffMember> $staff */
    private function noMobile(array $staff): int
    {
        return Iter\count(Vec\filter($staff, static fn (StaffMember $entry): bool => null === $entry->getMobile() && null === $entry->getContactsErasedAt() && StaffLinkStatus::None === $entry->getLinkStatus()));
    }

    /**
     * @param list<StaffMember>   $staff
     * @param array<string, true> $stopped
     *
     * @return list<StaffMember>
     */
    private function stoppedOwed(array $staff, array $stopped): array
    {
        return Vec\values(Vec\filter($staff, static fn (StaffMember $entry): bool => self::owes($entry) && isset($stopped[$entry->getId()->toRfc4122()])));
    }
}
