<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

use App\Domain\Event\Model\ReplyDeadline;
use App\Domain\Messaging\GuestMessages\GuestEmailUnsubscribe;
use App\Domain\Messaging\GuestMessages\InvitationWording;
use App\Domain\Messaging\GuestReplies\GuestReplyWording;
use App\Domain\Messaging\Interfaces\ClosesForGuestsInterface;
use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\Interfaces\UsageLineInterface;
use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Messaging\Sms\FirstTexts;
use App\Domain\Messaging\Sms\PlainPunctuation;
use App\Domain\Messaging\Sms\SmsNoticeText;
use App\Domain\Messaging\Sms\SmsSenders;
use App\Entity\Event;
use App\Entity\Guest;
use App\Enum\AnswerDue;
use App\Enum\GuestChannel;
use App\Enum\GuestReply;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\NotificationEventRule;
use App\Enum\NotificationPriority;
use App\Enum\UsageLine;
use App\Locale\ListJoiner;
use App\Repository\EventRepository;
use App\Repository\GuestRepository;
use DateInterval;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use IntlDateFormatter;
use IntlDatePatternGenerator;
use LogicException;
use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** G3, "We still need your answer" (sc-3974): one a guest a day, on their invitation's channels (sc-112821), listing what they still owe that day as it stands when it goes, and never more than four days' for an event. */
final readonly class AnswerReminder implements NotificationTypeInterface, ClosesForGuestsInterface, UsageLineInterface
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
        private SmsNoticeText $smsNoticeText,
        private SmsSenders $smsSenders,
        private FirstTexts $firstTexts,
        private ListJoiner $listJoiner,
        private BeforeYouCome $beforeYouCome,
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
        return [NotificationChannel::Email, NotificationChannel::Sms];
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

    public function usageLine(array $payload): UsageLine
    {
        return UsageLine::Reminders;
    }

    public function isGuestMessage(): bool
    {
        return true;
    }

    public function collapseKey(array $payload): ?string
    {
        return BeforeYouCome::sameDay($payload);
    }

    /** Read again when it goes: the switch still on, or a guest's own day to be asked again (sc-1363), which the switch never holds; the guest still owing one of the day's answers, and fewer than four other days' sent to them for this event. Whether their address or number is reached is GuestReach's, as it fans out. */
    public function isStillDue(array $payload, ?Uuid $recipient = null): bool
    {
        $event = $this->event($payload);

        if (null === $event || [] === self::asked($event, $payload)) {
            return false;
        }

        if (null === $recipient) {
            return true;
        }

        $guest = $this->guestRepository->findOneInEvent($event->getId(), $recipient);

        return null !== $guest
            && [] !== $this->owedOn($event, $guest, $payload)
            && $this->sentTo($event, $recipient, self::sourceOf($payload)) < self::AT_MOST_PER_EVENT;
    }

    public function thread(array $payload): ?string
    {
        return null;
    }

    /** A reply, a Not sure yet answer and names close with replies, or at the event's start with no reply-by date; a guest's own day too, unless a host reopened them, when it closes at the start (sc-1363); meals with the soonest course still open that the guest's party owes. */
    public function closesFor(array $payload, array $recipients): array
    {
        $event = $this->event($payload);

        if (null === $event) {
            return [];
        }

        $now = $this->clock->now();
        $asked = self::asked($event, $payload);
        $owed = $this->answersOwed->owed($event, $now);
        $meals = $this->answersOwed->mealsBy($event, $now);
        $replies = ReplyDeadline::of($event)?->closesAt() ?? $event->getStartsAt();
        $reopened = Iter\contains($asked, AnswerDue::AskAgain) ? Dict\from_entries(Vec\map(
            Vec\filter($this->guestRepository->findOnList($event), static fn (Guest $guest): bool => null !== $guest->getRepliesReopenedAt()),
            static fn (Guest $guest): array => [$guest->getId()->toRfc4122(), true],
        )) : [];
        $closes = [];

        foreach ($recipients as $recipient) {
            $id = $recipient->toRfc4122();
            $last = Iter\last(Vec\sort(Vec\map(
                Vec\filter($owed[$id] ?? [], static fn (AnswerDue $due): bool => Iter\contains($asked, $due)),
                static fn (AnswerDue $due): DateTimeImmutable => match ($due) {
                    AnswerDue::Meals => $meals[$id] ?? $event->getStartsAt(),
                    AnswerDue::AskAgain => isset($reopened[$id]) ? $event->getStartsAt() : $replies,
                    default => $replies,
                },
            )));

            if (null !== $last) {
                $closes[$id] = $last;
            }
        }

        return $closes;
    }

    public function render(NotificationChannel $channel, Recipient $recipient, array $payloads): RenderedNotification
    {
        if (Iter\any($payloads, BeforeYouCome::isItsPayload(...))) {
            return $this->beforeYouCome->render($channel, $recipient, $payloads);
        }

        $event = $this->event($payloads[0]) ?? throw new LogicException('Its event went after it was found still due.');
        $guest = $this->guestRepository->findOneInEvent($event->getId(), $recipient->id) ?? throw new LogicException('Its guest went after they were found still due.');
        $owed = $this->owedOn($event, $guest, $payloads[0]);
        $locale = $recipient->locale;

        if (NotificationChannel::Sms === $channel) {
            return $this->text($event, $guest, $owed, $recipient);
        }

        $replyBy = self::replyDay($event);
        $words = [
            'event' => $event->getName(),
            'date' => $this->day($event->getStartsAt(), $event, $locale),
            'replyBy' => null === $replyBy ? '' : $this->day($replyBy, $event, $locale),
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
            ...Vec\map(self::buttons($owed), fn (array $button): string => $this->trans('guest_message.notice.link', ['label' => $this->trans($button[0], [], $locale), 'url' => $link . $button[1]], $locale)),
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
     * The copy's buttons: the guest page's answers while a reply is owed, two of them for the Not sure yet ask; a single meals or names ask its own; anything else the invitation.
     *
     * @param list<AnswerDue> $owed
     *
     * @return list<array{string, string}> each button's key and what it adds to the guest's link
     */
    private static function buttons(array $owed): array
    {
        $answer = static fn (GuestReply $reply): array => [InvitationWording::ANSWER_LABELS[$reply->value], InvitationWording::answerQuery($reply)];

        return match (true) {
            Iter\contains($owed, AnswerDue::Reply) => [$answer(GuestReply::Coming), $answer(GuestReply::NotComing), $answer(GuestReply::Maybe)],
            Iter\contains($owed, AnswerDue::NotSure) => [$answer(GuestReply::Coming), $answer(GuestReply::NotComing)],
            [AnswerDue::Meals] === $owed => [['answer_reminder.meals.button', '']],
            [AnswerDue::Names] === $owed => [['answer_reminder.names.button', '']],
            default => [['answer_reminder.open', '']],
        };
    }

    /** @param list<AnswerDue> $owed its dates carry no weekday, so a Saturday's text stays GSM-7 (sc-112821) */
    private function text(Event $event, Guest $guest, array $owed, Recipient $recipient): RenderedNotification
    {
        $number = $recipient->emailAddress ?? throw new LogicException('A text needs a number.');
        $locale = $recipient->locale;
        $organisation = $event->getOrganisation();
        $from = $this->smsSenders->to($number);
        $origin = Str\trim_right($this->webOrigin, '/');
        $replyDay = self::replyDay($event);
        $replyBy = null === $replyDay ? null : $this->day($replyDay, $event, $locale, 'yMMMMd');
        $words = [
            'hosts' => PlainPunctuation::of([] === $event->getHosts() ? $organisation->getName() : $this->guestReplyWording->names(Vec\values($event->getHosts()), $locale)),
            'greeting' => PlainPunctuation::of($guest->greeting()),
            'event' => PlainPunctuation::of($event->getName()),
            'date' => $this->day($event->getStartsAt(), $event, $locale, 'yMMMMd'),
            'replyBy' => $replyBy ?? '',
            'link' => $origin . Guest::PAGE_PATH . ($guest->getLinkToken() ?? throw new LogicException('A text needs the guest\'s page.')),
        ];
        $text = match (true) {
            [AnswerDue::Reply] === $owed && null !== $replyBy => $this->trans('answer_reminder.sms.reply', $words, $locale),
            [AnswerDue::NotSure] === $owed => $this->trans(null === $replyBy ? 'answer_reminder.sms.not_sure_no_date' : 'answer_reminder.sms.not_sure', $words, $locale),
            default => $this->trans('answer_reminder.sms.many', [
                ...$words,
                'list' => $this->listJoiner->join(
                    Vec\unique(Vec\map($owed, fn (AnswerDue $due): string => $this->trans('answer_reminder.sms.item.' . self::keyOf(AnswerDue::NotSure === $due ? AnswerDue::Reply : $due), [], $locale))),
                    'and',
                    $locale,
                ),
            ], $locale),
        };
        $first = $this->firstTexts->isFirst($organisation->getId(), $number);
        $stopLink = $origin . GuestEmailUnsubscribe::TEXTS_PAGE . $this->guestEmailUnsubscribe->token($guest->getId(), $organisation->getId(), GuestChannel::Texts);

        return new RenderedNotification('', $this->smsNoticeText->ended($text, $locale, $from, $first, $stopLink), senderName: $from->sender);
    }

    /**
     * @param array<string, mixed> $payload
     *
     * @return list<AnswerDue> what the day asks for
     */
    private static function dues(array $payload): array
    {
        return Vec\map(Type\vec(Type\string())->coerce($payload['dues'] ?? []), AnswerDue::from(...));
    }

    /** @param array<string, mixed> $payload */
    private static function sourceOf(array $payload): string
    {
        return Type\string()->coerce($payload['eventId'] ?? '') . ':' . Type\string()->coerce($payload['day'] ?? '');
    }

    private static function replyDay(Event $event): ?DateTimeImmutable
    {
        $replyBy = $event->getReplyBy();

        return null === $replyBy ? null : new DateTimeImmutable($replyBy->format('Y-m-d'), new DateTimeZone($event->getTimeZone()));
    }

    /**
     * @param array<string, mixed> $payload
     *
     * @return list<AnswerDue> what the day asks for as things stand: with the switch off, only the guests' own days (sc-1363)
     */
    private static function asked(Event $event, array $payload): array
    {
        $dues = self::dues($payload);

        return $event->remindsGuestsToAnswer() ? $dues : Vec\filter($dues, static fn (AnswerDue $due): bool => AnswerDue::AskAgain === $due);
    }

    /**
     * @param array<string, mixed> $payload
     *
     * @return list<AnswerDue> what the guest owes now of what the day asks for, a day they chose worded as any Not sure yet ask and only on its own day's send
     */
    private function owedOn(Event $event, Guest $guest, array $payload): array
    {
        $asked = self::asked($event, $payload);
        $owed = $this->answersOwed->owed($event, $this->clock->now())[$guest->getId()->toRfc4122()] ?? [];
        $theirDay = $guest->getAskAgainOn()?->format('Y-m-d') === ($payload['day'] ?? null);

        return AnswerDue::ordered(Vec\map(
            Vec\filter($owed, static fn (AnswerDue $due): bool => Iter\contains($asked, $due) && (AnswerDue::AskAgain !== $due || $theirDay)),
            static fn (AnswerDue $due): AnswerDue => AnswerDue::AskAgain === $due ? AnswerDue::NotSure : $due,
        ));
    }

    /** Days, not deliveries: a day's email and text are one reminder, and its text never counts its own day. */
    private function sentTo(Event $event, Uuid $recipient, string $source): int
    {
        return Type\int()->coerce($this->connection->fetchOne(
            <<<'SQL'
                SELECT COUNT(DISTINCT source_id)
                FROM notification_deliveries
                WHERE type = :type
                  AND event_id = :event
                  AND recipient_kind = :kind
                  AND recipient_id = :recipient
                  AND status = :sent
                  AND collapsed_into IS NULL
                  AND source_id <> :source
                SQL,
            [
                'type' => self::NAME,
                'event' => $event->getId()->toRfc4122(),
                'kind' => NotificationAudienceKind::Guest->value,
                'recipient' => $recipient->toRfc4122(),
                'sent' => NotificationDeliveryStatus::Sent->value,
                'source' => $source,
            ],
        ));
    }

    /** The soonest close of the courses the guest's party still owes, so a course already closed is never the date asked for. */
    private function picksClose(Event $event, Guest $guest, string $locale): string
    {
        $by = $this->answersOwed->mealsBy($event, $this->clock->now())[$guest->getId()->toRfc4122()] ?? null;

        return null === $by ? '' : $this->day($by, $event, $locale);
    }

    private function day(DateTimeImmutable $at, Event $event, string $locale, string $skeleton = 'EEEEdMMMMy'): string
    {
        $pattern = IntlDatePatternGenerator::create($locale)?->getBestPattern($skeleton) ?: 'EEEE d MMMM y';
        $formatter = IntlDateFormatter::create($locale, IntlDateFormatter::NONE, IntlDateFormatter::NONE, new DateTimeZone($event->getTimeZone()), null, $pattern);

        return $formatter?->format($at) ?: $at->format('l j F Y');
    }

    private static function keyOf(AnswerDue $due): string
    {
        return match ($due) {
            AnswerDue::Reply => 'reply',
            AnswerDue::NotSure, AnswerDue::AskAgain => 'not_sure',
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
