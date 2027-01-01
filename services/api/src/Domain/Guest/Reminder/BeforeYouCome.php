<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

use App\Domain\Messaging\GuestMessages\GuestEmailUnsubscribe;
use App\Domain\Messaging\GuestReplies\GuestReplyWording;
use App\Domain\Messaging\Interfaces\BeforeYouComeNoticeInterface;
use App\Domain\Messaging\Interfaces\GuestChannelsInterface;
use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\Interfaces\UsageLineInterface;
use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Messaging\Sms\FirstTexts;
use App\Domain\Messaging\Sms\Model\SmsPreview;
use App\Domain\Messaging\Sms\PlainPunctuation;
use App\Domain\Messaging\Sms\SmsNoticeText;
use App\Domain\Messaging\Sms\SmsSegmentCounter;
use App\Domain\Messaging\Sms\SmsSenders;
use App\Domain\Messaging\WhatsApp\Model\WhatsAppTemplateMessage;
use App\Domain\RunOfShow\GuestProgramme;
use App\Domain\Seating\SharedSeats;
use App\Entity\Event;
use App\Entity\Guest;
use App\Enum\AnswerDue;
use App\Enum\GuestChannel;
use App\Enum\GuestPagePhase;
use App\Enum\GuestReply;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\NotificationEventRule;
use App\Enum\NotificationPriority;
use App\Enum\UsageLine;
use App\Locale\SupportedLocales;
use App\Repository\EventRepository;
use App\Repository\GuestRepository;
use DateInterval;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\ArrayParameterType;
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

/** G4, "Before you come" (sc-4329): once to each Coming guest, the day before at 10:00 the event's time, or at once to a guest who says Coming after that, and never once the event has started. By email, and by WhatsApp or text too while the event's second switch is on. */
final readonly class BeforeYouCome implements BeforeYouComeNoticeInterface, NotificationTypeInterface, GuestChannelsInterface, UsageLineInterface
{
    public const string NAME = self::TYPE;

    public const string DAY = 'day';

    public const string LATE = 'late';

    public const string TEXTS = 'texts';

    public function __construct(
        private EventRepository $eventRepository,
        private GuestRepository $guestRepository,
        private AnswersOwed $answersOwed,
        private GuestEmailUnsubscribe $guestEmailUnsubscribe,
        private GuestReplyWording $guestReplyWording,
        private SharedSeats $sharedSeats,
        private GuestProgramme $guestProgramme,
        private SmsNoticeText $smsNoticeText,
        private SmsSenders $smsSenders,
        private FirstTexts $firstTexts,
        private Connection $connection,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
        #[Autowire(env: 'WHATSAPP_BEFORE_YOU_COME_TEMPLATE')]
        private string $whatsAppTemplate,
    ) {
    }

    public static function key(Event $event, string $kind, ?string $guest = null): string
    {
        return self::NAME . ':' . $event->getId()->toRfc4122() . ':' . $kind . (null === $guest ? '' : ':' . $guest);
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
        return [NotificationChannel::Email, NotificationChannel::Sms, NotificationChannel::WhatsApp];
    }

    public function eventRule(): NotificationEventRule
    {
        return NotificationEventRule::Automatic;
    }

    public function canBeSwitchedOff(): bool
    {
        return false;
    }

    /** A second before the start, so a text held to the start minute lapses there rather than going on the minute's tick. */
    public function tooLateAt(DateTimeImmutable $dueAt, ?EventTimes $event): ?DateTimeImmutable
    {
        return null === $event ? null : self::lapsesAt($event->startsAt);
    }

    public static function lapsesAt(DateTimeImmutable $startsAt): DateTimeImmutable
    {
        return $startsAt->sub(new DateInterval('PT1S'));
    }

    public function carriesCode(): bool
    {
        return false;
    }

    public function supersedesEarlier(): bool
    {
        return false;
    }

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

    /** The day's, which Reminders to answer shares, so a guest due both at 10:00 gets one message and is charged for one (sc-104). */
    public function collapseKey(array $payload): ?string
    {
        return self::DAY === ($payload['kind'] ?? self::DAY) ? self::sameDay($payload) : null;
    }

    /** @param array<string, mixed> $payload */
    public static function sameDay(array $payload): string
    {
        return 'guests.day:' . Type\string()->coerce($payload['eventId'] ?? '') . ':' . Type\string()->coerce($payload['day'] ?? '');
    }

    /** @param array<string, mixed> $payload */
    public static function isItsPayload(array $payload): bool
    {
        return isset($payload['kind']);
    }

    public function emails(array $payload): bool
    {
        return self::TEXTS !== ($payload['kind'] ?? null);
    }

    public function texts(array $payload): bool
    {
        return $this->event($payload)?->textsBeforeYouCome() ?? false;
    }

    /** Read again when it goes: the switch still on and the guest still Coming, with no Before you come gone to them before. The texts' catch-up only to a guest still without an email address. */
    public function isStillDue(array $payload, ?Uuid $recipient = null): bool
    {
        $event = $this->event($payload);

        if (null === $event || !$event->sendsBeforeYouCome() || $this->clock->now() >= $event->getStartsAt()) {
            return false;
        }

        if (self::TEXTS === ($payload['kind'] ?? null) && !$event->textsBeforeYouCome()) {
            return false;
        }

        if (null === $recipient) {
            return true;
        }

        $guest = $this->guestRepository->findOneInEvent($event->getId(), $recipient);

        if (null === $guest || GuestReply::Coming !== $guest->getReply()) {
            return false;
        }

        if (self::RECOVERY === ($payload['kind'] ?? null)) {
            return true;
        }

        if (self::TEXTS === ($payload['kind'] ?? null)) {
            return (null === $guest->getEmail() || '' === $guest->getEmail()) && !$this->wentTo($event, $recipient, self::sourceOf($payload), [NotificationChannel::Sms, NotificationChannel::WhatsApp]);
        }

        return !$this->wentTo($event, $recipient, self::sourceOf($payload), [NotificationChannel::Email, NotificationChannel::Sms, NotificationChannel::WhatsApp], $event->getId()->toRfc4122() . ':' . self::TEXTS);
    }

    public function thread(array $payload): ?string
    {
        return null;
    }

    public function render(NotificationChannel $channel, Recipient $recipient, array $payloads): RenderedNotification
    {
        $reminders = Vec\filter($payloads, static fn (array $payload): bool => !self::isItsPayload($payload));
        $payloads = Vec\filter($payloads, self::isItsPayload(...));
        $event = $this->event($payloads[0] ?? []) ?? throw new LogicException('Its event went after it was found still due.');
        $guest = $this->guestRepository->findOneInEvent($event->getId(), $recipient->id) ?? throw new LogicException('Its guest went after they were found still due.');
        $locale = $recipient->locale;
        $link = Str\trim_right($this->webOrigin, '/') . Guest::PAGE_PATH . ($guest->getLinkToken() ?? throw new LogicException('Before you come needs the guest\'s page.'));

        if (NotificationChannel::Sms === $channel) {
            return $this->text($event, $guest, $recipient, $link);
        }

        if (NotificationChannel::WhatsApp === $channel) {
            return $this->whatsApp($event, $guest, $locale);
        }

        $words = [
            'event' => $event->getName(),
            'date' => $this->day($event, SupportedLocales::dates($locale), 'EEEEMMMd'),
            'time' => $this->day($event, $locale, 'Hm'),
            'venue' => $event->getVenueName() ?? '',
        ];
        $address = $event->getVenueAddress();
        $seating = $this->sharedSeats->of($guest);
        $seat = $seating['seat'] ?? null;
        $programme = $this->guestProgramme->of($event, GuestPagePhase::Live);
        $blocks = [
            BeforeYouComeBlock::line(BeforeYouComeRow::text($this->trans('guest_message.notice.dear', ['greeting' => $guest->greeting()], $locale))),
            BeforeYouComeBlock::line(BeforeYouComeRow::text($this->trans('before_you_come.email.opening', $words, $locale))),
            ...$this->stillNeeded($event, $guest, $reminders, $link, $locale),
            BeforeYouComeBlock::of([
                BeforeYouComeRow::heading($this->trans('before_you_come.email.when', [], $locale)),
                BeforeYouComeRow::text($this->trans('before_you_come.email.when_value', $words, $locale)),
            ]),
            BeforeYouComeBlock::of([
                BeforeYouComeRow::heading($this->trans('before_you_come.email.where', [], $locale)),
                ...Vec\map(Vec\filter([$event->getVenueName() ?? '', $address ?? ''], static fn (string $line): bool => '' !== $line), BeforeYouComeRow::text(...)),
                ...null === $address || '' === $address ? [] : [BeforeYouComeRow::link($this->trans('before_you_come.email.maps', [], $locale), 'https://www.google.com/maps/search/?api=1&query=' . \rawurlencode($address))],
            ]),
            ...null === $seat ? [] : [BeforeYouComeBlock::of([BeforeYouComeRow::heading($this->trans('before_you_come.email.table', [], $locale)), BeforeYouComeRow::text(Type\string()->coerce($seat['name'] ?? ''))])],
            ...null === $seating || null !== $seat ? [] : [$this->householdSeats($seating['elsewhere'], $locale)],
            ...$this->comingWithYou($guest, $locale),
            BeforeYouComeBlock::of([
                BeforeYouComeRow::heading($this->trans('before_you_come.email.code', [], $locale)),
                BeforeYouComeRow::text($this->trans('before_you_come.email.code_line', [], $locale)),
                BeforeYouComeRow::button($this->trans('before_you_come.email.show_code', [], $locale), $link),
            ]),
            ...[] === $programme ? [] : [BeforeYouComeBlock::of([
                BeforeYouComeRow::heading($this->trans(Iter\count(Vec\unique(Vec\map($programme, static fn (array $item): string => $item['day']))) > 1 ? 'guest.programme' : 'guest.the_day', [], $locale)),
                ...Vec\map($programme, static fn (array $item): BeforeYouComeRow => BeforeYouComeRow::text($item['title'])),
                BeforeYouComeRow::link($this->trans('before_you_come.email.programme_link', [], $locale), $link),
            ])],
            BeforeYouComeBlock::of([
                BeforeYouComeRow::strongButton($this->trans('before_you_come.email.my_page', [], $locale), $link),
                BeforeYouComeRow::quiet($this->trans('before_you_come.email.my_page_line', [], $locale)),
            ]),
            BeforeYouComeBlock::line(BeforeYouComeRow::text($this->trans('before_you_come.email.forward', [], $locale))),
            BeforeYouComeBlock::foot(BeforeYouComeRow::text($this->trans('guest_message.notice.footer', ['hosts' => $this->hosts($event, $locale)], $locale))),
            BeforeYouComeBlock::foot(BeforeYouComeRow::link($this->trans('guest_message.notice.unsubscribe_label', ['organisation' => $event->getOrganisation()->getName()], $locale), $this->guestEmailUnsubscribe->url($guest))),
        ];
        $subject = $this->trans('before_you_come.email.subject', $words, $locale);

        return new RenderedNotification(
            $subject,
            Str\join(Vec\map($blocks, fn (BeforeYouComeBlock $block): string => Str\join(Vec\map($block->rows, fn (BeforeYouComeRow $row): string => $this->plain($row, $locale)), "\n")), "\n\n"),
            unsubscribe: $this->guestEmailUnsubscribe->url($guest),
            senderName: $this->trans('guest_message.notice.from', ['organisation' => $event->getOrganisation()->getName()], $locale),
            html: BeforeYouComeHtml::of($subject, $this->trans('before_you_come.email.preview', [], $locale), $blocks, $locale),
        );
    }

    /**
     * @param list<array<string, mixed>> $reminders
     *
     * @return list<BeforeYouComeBlock>
     */
    private function stillNeeded(Event $event, Guest $guest, array $reminders, string $link, string $locale): array
    {
        $now = $this->clock->now();
        $owed = AnswerDue::ordered(Vec\filter(
            Vec\flat_map($reminders, fn (array $payload): array => $this->answersOwed->onDay($event, $guest, $payload, $now)),
            static fn (AnswerDue $due): bool => AnswerDue::Names === $due || AnswerDue::Meals === $due,
        ));

        if ([] === $owed) {
            return [];
        }

        $picksClose = $this->answersOwed->mealsBy($event, $now)[$guest->getId()->toRfc4122()] ?? null;
        $words = ['picksClose' => null === $picksClose ? '' : $this->day($event, $locale, 'EEEEdMMMMy', $picksClose)];

        return [BeforeYouComeBlock::owes([
            BeforeYouComeRow::heading($this->trans('before_you_come.email.still_need', [], $locale)),
            ...Vec\map($owed, fn (AnswerDue $due): BeforeYouComeRow => BeforeYouComeRow::item($this->trans('answer_reminder.many.' . (AnswerDue::Names === $due ? 'names' : 'meals'), $words, $locale))),
            ...Vec\map(AnswerReminder::buttons($owed), fn (array $button): BeforeYouComeRow => BeforeYouComeRow::link($this->trans($button[0], [], $locale), $link . $button[1])),
        ])];
    }

    private function plain(BeforeYouComeRow $row, string $locale): string
    {
        return match ($row->kind) {
            BeforeYouComeRowKind::Item => '- ' . $row->text,
            BeforeYouComeRowKind::Link, BeforeYouComeRowKind::Button, BeforeYouComeRowKind::StrongButton => $this->labelled($row->text, $row->url ?? '', $locale),
            BeforeYouComeRowKind::Heading, BeforeYouComeRowKind::Text, BeforeYouComeRowKind::Quiet => $row->text,
        };
    }

    /**
     * sc-166645: a household Coming without its named guest has no table of its own, so each seated companion's table stands in for it.
     *
     * @param list<array{name: ?string, seat: array<string, mixed>}> $seats
     */
    private function householdSeats(array $seats, string $locale): BeforeYouComeBlock
    {
        return BeforeYouComeBlock::of([
            BeforeYouComeRow::heading($this->trans('before_you_come.email.household', [], $locale)),
            ...Vec\map($seats, fn (array $one): BeforeYouComeRow => BeforeYouComeRow::text($this->trans('before_you_come.email.household_seat', [
                'name' => $one['name'] ?? $this->trans('before_you_come.email.your_guest', [], $locale),
                'place' => Type\string()->coerce($one['seat']['name'] ?? ''),
            ], $locale))),
        ]);
    }

    /** @return list<BeforeYouComeBlock> */
    private function comingWithYou(Guest $guest, string $locale): array
    {
        $coming = Vec\filter(
            $this->guestRepository->findCompanionsOf($guest),
            static fn (Guest $companion): bool => null === $companion->getRemovedAt() && !$companion->isNotComingByGuest(),
        );

        if ([] === $coming) {
            return [];
        }

        $named = Vec\filter_nulls(Vec\map($coming, static fn (Guest $companion): ?string => '' === ($companion->getFullName() ?? '') ? null : $companion->getFullName()));
        $unnamed = Iter\count($coming) - Iter\count($named);

        return [BeforeYouComeBlock::of([
            BeforeYouComeRow::heading($this->trans($guest->isComingWithoutHolder() ? 'before_you_come.email.who_is_coming' : 'before_you_come.email.coming_with_you', [], $locale)),
            ...Vec\map($named, BeforeYouComeRow::text(...)),
            ...0 === $unnamed ? [] : [BeforeYouComeRow::text($this->trans('before_you_come.email.not_yet_named', ['count' => $unnamed], $locale))],
        ])];
    }

    private function text(Event $event, Guest $guest, Recipient $recipient, string $link): RenderedNotification
    {
        $number = $recipient->emailAddress ?? throw new LogicException('A text needs a number.');
        $first = $this->firstTexts->isFirst($event->getOrganisation()->getId(), $number);

        return new RenderedNotification('', $this->smsText($event, $guest, $number, $recipient->locale, $first, $link), senderName: $this->smsSenders->to($number)->sender);
    }

    public function smsPreview(Event $event, Guest $guest, string $locale): ?SmsPreview
    {
        $number = $guest->getMobile();
        if (null === $number || '' === $number) {
            return null;
        }

        $first = $this->firstTexts->isFirst($event->getOrganisation()->getId(), $number);
        $text = $this->smsText($event, $guest, $number, $locale, $first);

        return new SmsPreview($text, SmsSegmentCounter::count($text), $first);
    }

    /** The text as it goes to that number, which sc-5937's figure counts the parts of. Its date carries no weekday, every name goes with plain punctuation, and it never says "tomorrow", since a late Coming gets it the same day. */
    public function smsText(Event $event, Guest $guest, string $number, string $locale, bool $first, ?string $link = null): string
    {
        $organisation = $event->getOrganisation();
        $link ??= Str\trim_right($this->webOrigin, '/') . Guest::PAGE_PATH . ($guest->getLinkToken() ?? throw new LogicException('Before you come needs the guest\'s page.'));
        $text = $this->trans('before_you_come.sms', [
            'hosts' => PlainPunctuation::of($this->hosts($event, $locale)),
            'event' => PlainPunctuation::of($event->getName()),
            'date' => $this->day($event, SupportedLocales::dates($locale), 'yMMMMd'),
            'time' => PlainPunctuation::of($this->day($event, $locale, 'Hm')),
            'venue' => PlainPunctuation::of($event->getVenueName() ?? ''),
            'link' => $link,
        ], $locale);
        $stopLink = Str\trim_right($this->webOrigin, '/') . GuestEmailUnsubscribe::TEXTS_PAGE . $this->guestEmailUnsubscribe->token($guest->getId(), $organisation->getId(), GuestChannel::Texts);

        return $this->smsNoticeText->ended($text, $locale, $this->smsSenders->to($number), $first, $stopLink);
    }

    /** Its own approved template, never the notice's: no link in the body, the guest's page at its My page button. */
    private function whatsApp(Event $event, Guest $guest, string $locale): RenderedNotification
    {
        $words = [
            'hosts' => $this->hosts($event, $locale),
            'event' => $event->getName(),
            'date' => $this->day($event, SupportedLocales::dates($locale), 'yMMMMd'),
            'time' => $this->day($event, $locale, 'Hm'),
            'venue' => $event->getVenueName() ?? '',
        ];
        $template = new WhatsAppTemplateMessage($this->whatsAppTemplate, $locale, Vec\values($words), $guest->getLinkToken() ?? throw new LogicException('Before you come needs the guest\'s page.'));

        return new RenderedNotification('', $this->trans('before_you_come.whatsapp', $words, $locale), whatsApp: $template);
    }

    /** @return list<string> the guests a text or WhatsApp message of it has reached, from either send, or is going to from the day's; switching its texts on again reaches none of them */
    public function texted(Event $event): array
    {
        return $this->went($event, null, null, [NotificationChannel::Sms, NotificationChannel::WhatsApp], $event->getId()->toRfc4122() . ':' . self::TEXTS);
    }

    /**
     * A guest's own send ignores the texts' catch-up while it waits; the catch-up still gives way to it, so one of the two always goes.
     *
     * @param list<NotificationChannel> $channels
     */
    private function wentTo(Event $event, Uuid $recipient, string $notSource, array $channels, ?string $notWaitingOn = null): bool
    {
        return [] !== $this->went($event, $recipient, $notSource, $channels, $notWaitingOn);
    }

    /**
     * @param list<NotificationChannel> $channels
     *
     * @return list<string>
     */
    private function went(Event $event, ?Uuid $recipient, ?string $notSource, array $channels, ?string $notWaitingOn = null): array
    {
        return Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            <<<'SQL'
                SELECT DISTINCT recipient_id
                FROM notification_deliveries
                WHERE type = :type
                  AND event_id = :event
                  AND recipient_kind = :kind
                  AND (CAST(:recipient AS uuid) IS NULL OR recipient_id = CAST(:recipient AS uuid))
                  AND channel IN (:channels)
                  AND (status = :sent OR (status = :pending AND source_id <> :waiting))
                  AND (CAST(:source AS VARCHAR) IS NULL OR source_id <> :source)
                SQL,
            [
                'type' => self::NAME,
                'event' => $event->getId()->toRfc4122(),
                'kind' => NotificationAudienceKind::Guest->value,
                'recipient' => $recipient?->toRfc4122(),
                'channels' => Vec\map($channels, static fn (NotificationChannel $channel): string => $channel->value),
                'sent' => NotificationDeliveryStatus::Sent->value,
                'pending' => NotificationDeliveryStatus::Pending->value,
                'waiting' => $notWaitingOn ?? $notSource,
                'source' => $notSource,
            ],
            ['channels' => ArrayParameterType::STRING],
        ));
    }

    /** @param array<string, mixed> $payload */
    public static function sourceOf(array $payload): string
    {
        $event = Type\string()->coerce($payload['eventId'] ?? '');

        return match ($payload['kind'] ?? self::DAY) {
            self::LATE => $event . ':' . self::LATE . ':' . Type\string()->coerce($payload['guestId'] ?? ''),
            self::TEXTS => $event . ':' . self::TEXTS,
            default => $event . ':' . Type\string()->coerce($payload['day'] ?? ''),
        };
    }

    private function hosts(Event $event, string $locale): string
    {
        return [] === $event->getHosts() ? $event->getOrganisation()->getName() : $this->guestReplyWording->names(Vec\values($event->getHosts()), $locale);
    }

    private function day(Event $event, string $locale, string $skeleton, ?DateTimeImmutable $at = null): string
    {
        $at ??= $event->getStartsAt();
        $zone = new DateTimeZone($event->getTimeZone());
        $pattern = IntlDatePatternGenerator::create($locale)?->getBestPattern($skeleton) ?: ('Hm' === $skeleton ? 'HH:mm' : 'd MMMM y');
        $formatter = IntlDateFormatter::create($locale, IntlDateFormatter::NONE, IntlDateFormatter::NONE, $zone, null, $pattern);

        return $formatter?->format($at) ?: $at->setTimezone($zone)->format('Hm' === $skeleton ? 'H:i' : 'j F Y');
    }

    private function labelled(string $label, string $url, string $locale): string
    {
        return $this->trans('guest_message.notice.link', ['label' => $label, 'url' => $url], $locale);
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
