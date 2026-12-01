<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

use App\Domain\Messaging\GuestMessages\GuestEmailUnsubscribe;
use App\Domain\Messaging\GuestReplies\GuestReplyWording;
use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Entity\Event;
use App\Entity\Guest;
use App\Enum\AnswerDue;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\NotificationEventRule;
use App\Enum\NotificationPriority;
use App\Repository\EventRepository;
use App\Repository\GuestRepository;
use DateInterval;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use IntlDateFormatter;
use IntlDatePatternGenerator;
use LogicException;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** G3, "We still need your answer" (sc-3974): one email a guest a day, listing what they still owe that day as it stands when it goes, and never more than four for an event. */
final readonly class AnswerReminder implements NotificationTypeInterface
{
    public const string NAME = 'guests.answer_reminder';

    public const int AT_MOST_PER_EVENT = 4;

    public const string GRACE = 'PT1H';

    public function __construct(
        private EventRepository $eventRepository,
        private GuestRepository $guestRepository,
        private AnswersOwed $answersOwed,
        private GuestEmailUnsubscribe $guestEmailUnsubscribe,
        private GuestReplyWording $guestReplyWording,
        private Connection $connection,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
    }

    public static function key(Event $event, string $day): string
    {
        return self::NAME . ':' . $event->getId()->toRfc4122() . ':' . $day;
    }

    public function name(): string
    {
        return self::NAME;
    }

    public function audienceKind(): NotificationAudienceKind
    {
        return NotificationAudienceKind::Guest;
    }

    public function category(): NotificationCategory
    {
        return NotificationCategory::Messages;
    }

    public function priority(): NotificationPriority
    {
        return NotificationPriority::Normal;
    }

    public function channels(): array
    {
        return [NotificationChannel::Email];
    }

    /** Waits while paused, and none goes once the event is Finished or deleted (epic 36, §9). */
    public function eventRule(): NotificationEventRule
    {
        return NotificationEventRule::Automatic;
    }

    public function canBeSwitchedOff(): bool
    {
        return false;
    }

    /** An hour's grace for a busy worker, so a pause lifted later that day never sends it late (AC bullets 6 and 10). */
    public function tooLateAt(DateTimeImmutable $dueAt, ?EventTimes $event): ?DateTimeImmutable
    {
        return $dueAt->add(new DateInterval(self::GRACE));
    }

    public function carriesCode(): bool
    {
        return false;
    }

    public function supersedesEarlier(): bool
    {
        return false;
    }

    /** As a guest's message: GuestReach decides which addresses it skips, and the account-wide list never drops a guest from the send unseen. */
    public function reachesSuppressed(): bool
    {
        return true;
    }

    public function isGuestMessage(): bool
    {
        return true;
    }

    public function collapseKey(array $payload): ?string
    {
        return null;
    }

    /** Read again when it goes: the switch still on, the guest still owing one of the day's answers, and fewer than four sent to them for this event. Whether their address is reached is GuestReach's, as it fans out. */
    public function isStillDue(array $payload, ?Uuid $recipient = null): bool
    {
        $event = $this->event($payload);

        if (null === $event || !$event->remindsGuestsToAnswer()) {
            return false;
        }

        if (null === $recipient) {
            return true;
        }

        $guest = $this->guestRepository->findOneInEvent($event->getId(), $recipient);

        return null !== $guest
            && [] !== $this->owedOn($event, $guest, $payload)
            && $this->sentTo($event, $recipient) < self::AT_MOST_PER_EVENT;
    }

    public function thread(array $payload): ?string
    {
        return null;
    }

    public function render(NotificationChannel $channel, Recipient $recipient, array $payloads): RenderedNotification
    {
        $event = $this->event($payloads[0]) ?? throw new LogicException('Its event went after it was found still due.');
        $guest = $this->guestRepository->findOneInEvent($event->getId(), $recipient->id) ?? throw new LogicException('Its guest went after they were found still due.');
        $owed = $this->owedOn($event, $guest, $payloads[0]);
        $locale = $recipient->locale;
        $replyBy = $event->getReplyBy();
        $words = [
            'event' => $event->getName(),
            'date' => $this->day($event->getStartsAt(), $event, $locale),
            'replyBy' => null === $replyBy ? '' : $this->day(new DateTimeImmutable($replyBy->format('Y-m-d'), new DateTimeZone($event->getTimeZone())), $event, $locale),
            'picksClose' => $this->picksClose($event, $guest, $locale),
        ];
        $noDate = null === $replyBy;
        $link = Str\trim_right($this->webOrigin, '/') . Guest::PAGE_PATH . ($guest->getLinkToken() ?? '');

        if (1 === Iter\count($owed)) {
            $only = $owed[0];
            $subject = $this->trans('answer_reminder.' . self::keyOf($only) . '.subject', $words, $locale);
            $body = [$this->trans('answer_reminder.' . self::keyOf($only) . ($noDate && AnswerDue::NotSure === $only ? '.body_no_date' : '.body'), $words, $locale)];
        } else {
            $subject = $this->trans('answer_reminder.many.subject', $words, $locale);
            $body = [
                $this->trans('answer_reminder.many.body', $words, $locale),
                ...Vec\map($owed, fn (AnswerDue $due): string => '- ' . $this->trans('answer_reminder.many.' . self::keyOf($due), $words, $locale)),
            ];
        }

        $hosts = [] === $event->getHosts() ? $event->getOrganisation()->getName() : $this->guestReplyWording->names(Vec\values($event->getHosts()), $locale);
        $lines = [
            $this->trans('guest_message.notice.dear', ['greeting' => $guest->greeting()], $locale),
            '',
            ...$body,
            '',
            $this->trans('guest_message.notice.link', ['label' => $this->trans('answer_reminder.open', [], $locale), 'url' => $link], $locale),
            '',
            $this->trans('guest_message.notice.footer', ['hosts' => $hosts], $locale),
            '',
            $this->trans('guest_message.notice.link', ['label' => $this->trans('guest_message.notice.unsubscribe_label', ['organisation' => $event->getOrganisation()->getName()], $locale), 'url' => $this->guestEmailUnsubscribe->url($guest)], $locale),
        ];

        return new RenderedNotification(
            $subject,
            Str\join($lines, "\n"),
            unsubscribe: $this->guestEmailUnsubscribe->url($guest),
            senderName: $this->trans('guest_message.notice.from', ['organisation' => $event->getOrganisation()->getName()], $locale),
        );
    }

    /**
     * @param array<string, mixed> $payload
     *
     * @return list<AnswerDue> what the guest owes now of what the day asks for
     */
    private function owedOn(Event $event, Guest $guest, array $payload): array
    {
        $asked = Vec\map(Type\vec(Type\string())->coerce($payload['dues'] ?? []), AnswerDue::from(...));
        $owed = $this->answersOwed->owed($event, $this->clock->now())[$guest->getId()->toRfc4122()] ?? [];

        return Vec\filter($owed, static fn (AnswerDue $due): bool => Iter\contains($asked, $due));
    }

    private function sentTo(Event $event, Uuid $recipient): int
    {
        return Type\int()->coerce($this->connection->fetchOne(
            <<<'SQL'
                SELECT COUNT(*)
                FROM notification_deliveries
                WHERE type = :type
                  AND event_id = :event
                  AND recipient_kind = :kind
                  AND recipient_id = :recipient
                  AND status = :sent
                  AND collapsed_into IS NULL
                SQL,
            [
                'type' => self::NAME,
                'event' => $event->getId()->toRfc4122(),
                'kind' => NotificationAudienceKind::Guest->value,
                'recipient' => $recipient->toRfc4122(),
                'sent' => NotificationDeliveryStatus::Sent->value,
            ],
        ));
    }

    /** The soonest close of the courses the guest's party still owes, so a course already closed is never the date asked for. */
    private function picksClose(Event $event, Guest $guest, string $locale): string
    {
        $by = $this->answersOwed->mealsBy($event, $this->clock->now())[$guest->getId()->toRfc4122()] ?? null;

        return null === $by ? '' : $this->day($by, $event, $locale);
    }

    private function day(DateTimeImmutable $at, Event $event, string $locale): string
    {
        $pattern = IntlDatePatternGenerator::create($locale)?->getBestPattern('EEEEdMMMMy') ?: 'EEEE d MMMM y';
        $formatter = IntlDateFormatter::create($locale, IntlDateFormatter::NONE, IntlDateFormatter::NONE, new DateTimeZone($event->getTimeZone()), null, $pattern);

        return $formatter?->format($at) ?: $at->format('l j F Y');
    }

    private static function keyOf(AnswerDue $due): string
    {
        return match ($due) {
            AnswerDue::Reply => 'reply',
            AnswerDue::NotSure => 'not_sure',
            AnswerDue::Names => 'names',
            AnswerDue::Meals => 'meals',
        };
    }

    /** @param array<string, mixed> $payload */
    private function event(array $payload): ?Event
    {
        $id = Type\string()->coerce($payload['eventId'] ?? '');

        return Uuid::isValid($id) ? $this->eventRepository->find($id) : null;
    }

    /** @param array<string, mixed> $parameters */
    private function trans(string $key, array $parameters, string $locale): string
    {
        return $this->translator->trans($key, $parameters, 'messages', $locale);
    }
}
