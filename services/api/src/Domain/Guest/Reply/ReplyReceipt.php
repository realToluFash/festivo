<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reply;

use App\Domain\Messaging\GuestMessages\GuestEmailUnsubscribe;
use App\Domain\Messaging\GuestReplies\GuestReplyWording;
use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\Mail\EmailColours;
use App\Domain\Messaging\Mail\EmailLayout;
use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Entity\Event;
use App\Entity\Guest;
use App\Enum\GuestReply;
use App\Enum\NeedKind;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\NotificationEventRule;
use App\Enum\NotificationPriority;
use App\Repository\EventRepository;
use App\Repository\GuestNeedRepository;
use App\Repository\GuestRepository;
use DateTimeImmutable;
use DateTimeZone;
use IntlDateFormatter;
use IntlDatePatternGenerator;
use LogicException;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** G2, the reply receipt (sc-4328): one email, free, 5 minutes after a guest's last change to their reply, built from the reply as it stands when it goes. It never names a need (GDPR Art. 9). */
final readonly class ReplyReceipt implements NotificationTypeInterface
{
    public const string NAME = 'guests.reply_receipt';

    private const array ANSWER_KEYS = [
        GuestReply::Coming->value => 'coming',
        GuestReply::NotComing->value => 'not_coming',
        GuestReply::Maybe->value => 'not_sure',
    ];

    public function __construct(
        private EventRepository $eventRepository,
        private GuestRepository $guestRepository,
        private GuestNeedRepository $guestNeedRepository,
        private GuestEmailUnsubscribe $guestEmailUnsubscribe,
        private GuestReplyWording $guestReplyWording,
        private TranslatorInterface $translator,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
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

    public function eventRule(): NotificationEventRule
    {
        return NotificationEventRule::Automatic;
    }

    public function canBeSwitchedOff(): bool
    {
        return false;
    }

    public function tooLateAt(DateTimeImmutable $dueAt, ?EventTimes $event): ?DateTimeImmutable
    {
        return null;
    }

    public function carriesCode(): bool
    {
        return false;
    }

    public function supersedesEarlier(): bool
    {
        return false;
    }

    /** As a guest's message: GuestReach records a suppressed address Not sent with why, rather than the account-wide list dropping it unseen. */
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

    public function isStillDue(array $payload, ?Uuid $recipient = null): bool
    {
        $event = $this->event($payload);

        return null !== $event && null !== $this->guest($event, $payload);
    }

    public function thread(array $payload): ?string
    {
        return null;
    }

    public function render(NotificationChannel $channel, Recipient $recipient, array $payloads): RenderedNotification
    {
        $payload = Iter\last($payloads);
        $event = $this->event($payload) ?? throw new LogicException('Its event went after it was found still due.');
        $guest = $this->guest($event, $payload) ?? throw new LogicException('Its guest went after they were found still due.');
        $locale = $recipient->locale;
        $answer = $guest->isComingWithoutHolder() ? 'household' : self::ANSWER_KEYS[($guest->getReply() ?? GuestReply::NoReply)->value] ?? throw new LogicException('A receipt is for an answer.');
        $organisation = $event->getOrganisation()->getName();
        $hosts = [] === $event->getHosts() ? $organisation : $this->guestReplyWording->names(Vec\values($event->getHosts()), $locale);
        $words = ['event' => $event->getName(), 'hosts' => $hosts, 'organisation' => $organisation, 'greeting' => $guest->greeting()];
        $companions = GuestReply::Coming === $guest->getReply() ? $this->guestRepository->findCompanionsOf($guest) : [];
        $page = Str\trim_right($this->webOrigin, '/') . Guest::PAGE_PATH . ($guest->getLinkToken() ?? throw new LogicException('A receipt needs the guest\'s page.'));
        $unsubscribe = $this->guestEmailUnsubscribe->url($guest);
        $zone = new DateTimeZone($event->getTimeZone());
        $where = Vec\filter(
            [Str\trim($event->getVenueName() ?? ''), Str\trim($event->getVenueAddress() ?? '')],
            static fn (string $line): bool => '' !== $line,
        );

        $receipt = [
            'preview' => $this->trans('reply_receipt.preview', $words, $locale),
            'dear' => $this->trans('guest_message.notice.dear', $words, $locale),
            'opening' => $this->trans('reply_receipt.opening', $words, $locale),
            'answer' => $this->trans('reply_receipt.answer.' . $answer, $words, $locale),
            'recorded' => Type\bool()->coerce($payload['byHost'] ?? false) ? $this->trans('reply_receipt.recorded', $words, $locale) : null,
            'withTitle' => [] === $companions ? null : $this->trans($guest->isComingWithoutHolder() ? 'reply_receipt.who' : 'reply_receipt.with', $words, $locale),
            'with' => [
                ...$guest->isComingWithoutHolder() ? [$this->trans('reply_receipt.companion.not_coming', ['name' => $guest->getFullName() ?? ''], $locale)] : [],
                ...Vec\map($companions, fn (Guest $place): string => null === $place->getFullName()
                    ? $this->trans('reply_receipt.companion.unnamed', [], $locale)
                    : $this->trans('reply_receipt.companion.' . ($place->isNotComingByGuest() ? 'not_coming' : 'coming'), ['name' => $place->getFullName() ?? ''], $locale)),
            ],
            'whenTitle' => $this->trans('reply_receipt.when', $words, $locale),
            'when' => $this->trans('reply_receipt.when_line', [
                'date' => self::formatted($event->getStartsAt(), $zone, $locale, 'EEEEMMMd'),
                'time' => self::formatted($event->getStartsAt(), $zone, $locale, 'Hm'),
            ], $locale),
            'whereTitle' => [] === $where ? null : $this->trans('reply_receipt.where', $words, $locale),
            'where' => $where,
            'needs' => $this->gaveNeeds([$guest, ...$companions]) ? $this->trans('reply_receipt.needs', $words, $locale) : null,
            'change' => $this->trans('reply_receipt.change', $words, $locale),
            'under' => $this->trans('reply_receipt.under', $words, $locale),
            'footer' => $this->trans('invitation.email.footer', $words, $locale),
            'stop' => $this->trans('guest_message.notice.unsubscribe_label', $words, $locale),
        ];

        return new RenderedNotification(
            $this->trans('reply_receipt.subject.' . $answer, $words, $locale),
            self::plain(
                $receipt,
                $this->trans('guest_message.notice.link', ['label' => $receipt['change'], 'url' => $page], $locale),
                $this->trans('guest_message.notice.link', ['label' => $receipt['stop'], 'url' => $unsubscribe], $locale),
            ),
            unsubscribe: $unsubscribe,
            senderName: $this->trans('guest_message.notice.from', $words, $locale),
            html: self::html($event->getName(), $receipt, $page, $unsubscribe, $locale),
        );
    }

    /** @param list<Guest> $people the guest's dietary needs and their companions': allergies and diets, never access or the hosts' note */
    private function gaveNeeds(array $people): bool
    {
        $dietary = [NeedKind::Allergen, NeedKind::Diet];

        return Iter\any($this->guestNeedRepository->findCodesFor($people), static fn (array $need): bool => Iter\contains($dietary, $need['kind']))
            || Iter\any($people, static fn (Guest $person): bool => Iter\any($dietary, static fn (NeedKind $kind): bool => null !== $person->getOther($kind)));
    }

    /** @param array{preview: string, dear: string, opening: string, answer: string, recorded: ?string, withTitle: ?string, with: list<string>, whenTitle: string, when: string, whereTitle: ?string, where: list<string>, needs: ?string, change: string, under: string, footer: string, stop: string} $receipt */
    private static function plain(array $receipt, string $change, string $stop): string
    {
        return Str\join(Vec\filter_nulls([
            $receipt['dear'],
            $receipt['opening'],
            Str\join(Vec\filter_nulls([$receipt['answer'], $receipt['recorded']]), "\n"),
            self::block($receipt['withTitle'], $receipt['with']),
            self::block($receipt['whenTitle'], [$receipt['when']]),
            self::block($receipt['whereTitle'], $receipt['where']),
            $receipt['needs'],
            $change,
            $receipt['under'],
            $receipt['footer'] . "\n" . $stop,
        ]), "\n\n");
    }

    /** @param list<string> $lines */
    private static function block(?string $title, array $lines): ?string
    {
        return null === $title ? null : Str\join([$title, ...$lines], "\n");
    }

    /**
     * The invitation's card (sc-3971) as ReplyReceipt-Email draws it: When and Where side by side from 480, stacked under it, where Change my answer goes full width. A line with nothing to say is left out.
     *
     * @param array{preview: string, dear: string, opening: string, answer: string, recorded: ?string, withTitle: ?string, with: list<string>, whenTitle: string, when: string, whereTitle: ?string, where: list<string>, needs: ?string, change: string, under: string, footer: string, stop: string} $receipt
     */
    private static function html(string $event, array $receipt, string $page, string $unsubscribe, string $locale): string
    {
        $e = static fn (string $text): string => \htmlspecialchars($text, \ENT_QUOTES | \ENT_HTML5, 'UTF-8');
        $font = EmailLayout::FONT;
        $ink = EmailColours::INK;
        $secondary = EmailColours::INK_SECONDARY;
        $card = EmailColours::CARD;
        $pageColour = EmailColours::PAGE;
        $border = EmailColours::BORDER;
        $letter = "font-family:{$font};font-size:16px;line-height:24px;color:{$ink};";
        $small = "font-family:{$font};font-size:14px;line-height:20px;color:{$secondary};";
        $heading = "font-family:{$font};font-size:14px;line-height:20px;font-weight:bold;color:{$secondary};padding:0 0 4px 0;";
        $row = static fn (string $inner, string $style = ''): string => '<tr><td style="padding:0 0 18px 0;' . $style . '">' . $inner . '</td></tr>';
        /** @param list<string> $texts */
        $lines = static fn (array $texts): string => Str\join(Vec\map($texts, static fn (string $text): string => '<div style="' . $letter . '">' . $e($text) . '</div>'), '');
        /** @param list<string> $texts */
        $block = static fn (string $title, array $texts): string => '<div style="' . $heading . '">' . $e($title) . '</div>' . $lines($texts);

        $recorded = $receipt['recorded'];
        $answer = '<div style="font-family:' . $font . ';font-size:20px;line-height:28px;font-weight:bold;color:' . $ink . ';">' . $e($receipt['answer']) . '</div>'
            . (null === $recorded ? '' : '<div style="padding:4px 0 0 0;font-family:' . $font . ';font-size:15px;line-height:22px;color:' . $secondary . ';">' . $e($recorded) . '</div>');
        $withTitle = $receipt['withTitle'];
        $whereTitle = $receipt['whereTitle'];
        $needs = $receipt['needs'];
        $when = '<td class="fact" valign="top" style="display:block;padding:0 0 18px 0;">' . $block($receipt['whenTitle'], [$receipt['when']]) . '</td>';
        $where = null === $whereTitle ? '' : '<td class="fact" valign="top" style="display:block;padding:0 0 18px 0;">' . $block($whereTitle, $receipt['where']) . '</td>';

        $body = Str\join(Vec\filter_nulls([
            $row($e($receipt['dear']), $letter),
            $row($e($receipt['opening']), $letter),
            $row($answer),
            null === $withTitle ? null : $row($block($withTitle, $receipt['with'])),
            '<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>' . $when . $where . '</tr></table></td></tr>',
            null === $needs ? null : $row($e($needs), $letter),
            '<tr><td style="padding:0 0 10px 0;"><table class="change" role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr>'
                . '<td align="center" style="border-radius:12px;background:' . $ink . ';">'
                . '<a href="' . $e($page) . '" style="display:block;padding:14px 24px;font-family:' . $font . ';font-size:15px;line-height:20px;font-weight:bold;color:' . $card . ';text-decoration:none;text-align:center;">' . $e($receipt['change']) . '</a>'
                . '</td></tr></table></td></tr>',
            '<tr><td style="' . $small . '">' . $e($receipt['under']) . '</td></tr>',
        ]), "\n");
        $lang = $e($locale);
        $spacer = EmailLayout::runOnGuard();
        $preview = $e($receipt['preview']);
        $footer = $e($receipt['footer']);
        $stop = $e($receipt['stop']);

        return <<<HTML
            <!DOCTYPE html>
            <html lang="{$lang}">
            <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <meta name="color-scheme" content="light">
            <meta name="supported-color-schemes" content="light">
            <title>{$e($event)}</title>
            <style>
            .change { width: 100% !important; }
            @media (min-width: 480px) {
              .card { padding: 32px !important; }
              .fact { display: table-cell !important; width: 50% !important; padding: 0 24px 18px 0 !important; }
              .change { width: auto !important; }
            }
            </style>
            </head>
            <body style="margin:0;padding:0;background:{$pageColour};">
            <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">{$preview}{$spacer}</div>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:{$pageColour};">
            <tr><td align="center" style="padding:24px 12px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;border-collapse:separate;">
            <tr><td class="card" style="padding:24px 20px;background:{$card};border:1px solid {$border};border-radius:16px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            {$body}
            </table>
            </td></tr>
            <tr><td align="center" style="padding:20px 8px 0 8px;{$small}text-align:center;">{$footer}</td></tr>
            <tr><td align="center" style="{$small}text-align:center;line-height:44px;"><a href="{$e($unsubscribe)}" style="color:{$secondary};text-decoration:underline;">{$stop}</a></td></tr>
            </table>
            </td></tr>
            </table>
            </body>
            </html>
            HTML;
    }

    private static function formatted(DateTimeImmutable $at, DateTimeZone $zone, string $locale, string $skeleton): string
    {
        $pattern = IntlDatePatternGenerator::create($locale)?->getBestPattern($skeleton) ?: ('Hm' === $skeleton ? 'HH:mm' : 'EEEE d MMM');
        $formatter = IntlDateFormatter::create($locale, IntlDateFormatter::NONE, IntlDateFormatter::NONE, $zone, null, $pattern);

        return $formatter?->format($at) ?: $at->setTimezone($zone)->format('Hm' === $skeleton ? 'H:i' : 'l j M');
    }

    /** @param array<string, mixed> $payload */
    private function event(array $payload): ?Event
    {
        $id = Type\string()->coerce($payload['eventId'] ?? '');

        return Uuid::isValid($id) ? $this->eventRepository->find($id) : null;
    }

    /** @param array<string, mixed> $payload the guest, still on the list and still with an answer */
    private function guest(Event $event, array $payload): ?Guest
    {
        $id = Type\string()->coerce($payload['guestId'] ?? '');
        $guest = Uuid::isValid($id) ? $this->guestRepository->findOneInEvent($event->getId(), Uuid::fromString($id)) : null;

        return null === $guest || $guest->isErased() || null !== $guest->getHost() || !Iter\contains_key(self::ANSWER_KEYS, ($guest->getReply() ?? GuestReply::NoReply)->value) ? null : $guest;
    }

    /** @param array<string, string> $parameters */
    private function trans(string $key, array $parameters, string $locale): string
    {
        return $this->translator->trans($key, $parameters, 'messages', $locale);
    }
}
