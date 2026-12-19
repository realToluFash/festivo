<?php

declare(strict_types=1);

namespace App\Domain\Messaging\ChangeNotices;

use App\Domain\Messaging\EventChanges\VenueChange;
use App\Domain\Messaging\GuestMessages\GuestEmailUnsubscribe;
use App\Domain\Messaging\GuestReplies\GuestReplyWording;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Messaging\Sms\Model\SmsFrom;
use App\Domain\Messaging\Sms\PlainPunctuation;
use App\Domain\Messaging\Sms\SmsNoticeText;
use App\Domain\Messaging\Sms\SmsSegmentCounter;
use App\Domain\Messaging\WhatsApp\WhatsAppParameter;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestMessage;
use App\Enum\GuestChannel;
use App\Locale\SupportedLocales;
use DateTimeImmutable;
use DateTimeZone;
use IntlDateFormatter;
use IntlDatePatternGenerator;
use LogicException;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Soirely's prepared change message (sc-4330). The hosts' note is never in it: it goes on the guest's page only. */
final readonly class ChangeNoticeWording
{
    public function __construct(
        private TranslatorInterface $translator,
        private GuestReplyWording $guestReplyWording,
        private GuestEmailUnsubscribe $guestEmailUnsubscribe,
        private SmsNoticeText $smsNoticeText,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
    }

    /** @param list<ChangeLine> $lines */
    public function subject(Event $event, array $lines, string $locale): string
    {
        $kinds = self::kindsOf($lines);
        $key = 1 === Iter\count($kinds) && 'details' !== $kinds[0] ? $kinds[0] : 'details';

        return $this->trans('change_notice.subject.' . $key, ['event' => $event->getName()], $locale);
    }

    /**
     * @param list<array{kind: string, guests: ?int, name?: string}> $items
     *
     * @return array{title: string, openYourPage: string, items: list<array{kind: string, guests: ?int, line: string, name?: string}>, guests: int}
     */
    public function preview(GuestMessage $message, string $locale, array $items): array
    {
        $event = $message->getEvent();
        $details = $message->getChangeDetails() ?? [];
        $first = [];

        foreach (Vec\sort(Vec\keys($details)) as $guestId) {
            foreach (ChangeLine::toldBy($message, $guestId) as $line) {
                $first[$line->kind] ??= $line;
            }
        }

        $shown = Vec\map($items, fn (array $item): array => [
            ...$item,
            'line' => $this->line($event, $first[$item['kind']], $locale),
        ]);

        return [
            'title' => $this->subject($event, Vec\values($first), $locale),
            'openYourPage' => $this->trans('change_notice.open_your_page', [], $locale),
            'items' => $shown,
            'guests' => Iter\count($details),
        ];
    }

    /**
     * @param non-empty-list<ChangeLine> $lines
     *
     * @return list<string>
     */
    public function pageLines(Event $event, array $lines, string $locale): array
    {
        return $this->lines($event, $lines, $locale, delivery: false);
    }

    /** @param non-empty-list<ChangeLine> $lines */
    public function email(Event $event, Guest $guest, array $lines, string $locale, bool $preview = false): RenderedNotification
    {
        $link = $this->origin() . Guest::PAGE_PATH . ($preview ? '…' : ($guest->getLinkToken() ?? throw new LogicException('A change needs the guest\'s page.')));
        $body = [
            $event->getName(),
            '',
            $this->trans('guest_message.notice.dear', ['greeting' => $guest->greeting()], $locale),
            '',
            ...$this->lines($event, $lines, $locale, delivery: true),
        ];
        $address = $this->newAddress($lines);

        if (null !== $address) {
            $body = [...$body, '', $address, $this->trans('guest_message.notice.link', ['label' => $this->trans('change_notice.open_in_maps', [], $locale), 'url' => 'https://www.google.com/maps/search/?api=1&query=' . \rawurlencode($address)], $locale)];
        }

        $unsubscribe = $preview ? $this->origin() . GuestEmailUnsubscribe::PAGE . '…' : $this->guestEmailUnsubscribe->url($guest);
        $body = [
            ...$body,
            '',
            $this->trans('guest_message.notice.link', ['label' => $this->trans('change_notice.open_your_page', [], $locale), 'url' => $link], $locale),
            '',
            $this->trans('guest_message.notice.link', ['label' => $this->trans('guest_message.notice.unsubscribe_label', ['organisation' => $event->getOrganisation()->getName()], $locale), 'url' => $unsubscribe], $locale),
        ];

        return new RenderedNotification(
            $this->subject($event, $lines, $locale),
            Str\join($body, "\n"),
            unsubscribe: $preview ? null : $this->guestEmailUnsubscribe->url($guest),
            senderName: $this->trans('guest_message.notice.from', ['organisation' => $event->getOrganisation()->getName()], $locale),
        );
    }

    /** @param non-empty-list<ChangeLine> $lines */
    public function text(Event $event, Guest $guest, array $lines, string $locale, SmsFrom $from, bool $first, bool $preview): string
    {
        $link = $this->origin() . Guest::PAGE_PATH . ($preview ? '…' : ($guest->getLinkToken() ?? throw new LogicException('A change needs the guest\'s page.')));
        $hosts = PlainPunctuation::of($this->hostsOf($event, $locale));
        $several = Iter\count(self::kindsOf($lines)) > 1;
        $newLink = !$several && ChangeLine::LINK === $lines[0]->kind;
        $message = $newLink
            ? $this->trans('change_notice.new_link', ['event' => PlainPunctuation::of($event->getName()), 'link' => $link], $locale)
            : PlainPunctuation::of($this->subject($event, $lines, $locale));
        $text = $this->trans('change_notice.sms_prefix', ['hosts' => $hosts, 'message' => $message], $locale);

        if (!$newLink) {
            $text = Str\join([
                $text,
                ...$several ? [] : Vec\map($lines, fn (ChangeLine $line): string => PlainPunctuation::of($this->line($event, $line, $locale, true))),
                $this->trans('change_notice.your_page', ['link' => $link], $locale),
            ], "\n");
        }

        $stopLink = $this->origin() . GuestEmailUnsubscribe::TEXTS_PAGE . ($preview ? '…' : $this->guestEmailUnsubscribe->token($guest->getId(), $event->getOrganisation()->getId(), GuestChannel::Texts));

        return $this->smsNoticeText->ended($text, $locale, $from, $first, $stopLink);
    }

    /** @param non-empty-list<ChangeLine> $lines */
    public function whatsAppParameter(Event $event, array $lines, string $locale): string
    {
        return WhatsAppParameter::of(Str\join($this->lines($event, $lines, $locale, delivery: true), "\n"));
    }

    public function line(Event $event, ChangeLine $line, string $locale, bool $sms = false, bool $delivery = false): string
    {
        $was = $line->was;
        $is = $line->is;

        return match ($line->kind) {
            ChangeLine::DATE => $this->trans($is->isMultiDay() ? 'change_notice.line.dates' : 'change_notice.line.date', ['new' => $this->days($is, $locale, $sms), 'old' => $this->days($was, $locale, $sms)], $locale),
            ChangeLine::START_TIME => $this->trans('change_notice.line.startTime', ['new' => $is->startTime, 'old' => $was->startTime], $locale),
            ChangeLine::VENUE, ChangeLine::VENUE_ADDED, ChangeLine::VENUE_GONE => $this->venueLine($was, $is, $locale),
            ChangeLine::VENUE_ADDRESS_ADDED => $this->trans('change_notice.line.venueAddressAdded', ['venue' => $is->venueName ?? '', 'address' => $is->venueAddress ?? ''], $locale),
            ChangeLine::CALLED_OFF, ChangeLine::ENDED_EARLY => $this->trans('change_notice.line.' . $line->kind, ['event' => $event->getName(), 'punctuation' => $sms || $delivery ? 'plain' : 'typographic'], $locale),
            default => $this->trans('change_notice.line.' . $line->kind, ['event' => $event->getName()], $locale),
        };
    }

    /**
     * @param non-empty-list<ChangeLine> $lines
     *
     * @return list<string>
     */
    private function lines(Event $event, array $lines, string $locale, bool $delivery): array
    {
        $headings = $delivery && Iter\count(self::kindsOf($lines)) > 1;
        $read = [];

        foreach ($lines as $line) {
            if ($headings) {
                $read[] = $this->trans('change_notice.item.' . $line->kind, [], $locale);
            }

            $read[] = $this->line($event, $line, $locale, delivery: $delivery);

            if (ChangeLine::TABLES === $line->kind && null !== $line->detail) {
                $read[] = $this->trans('change_notice.table', ['table' => $line->detail], $locale);
            }
        }

        return $read;
    }

    /** @param list<ChangeLine> $lines */
    private function newAddress(array $lines): ?string
    {
        foreach ($lines as $line) {
            $is = $line->is;

            if (!Iter\contains([ChangeLine::VENUE, ChangeLine::VENUE_ADDED], $line->kind) || null === $is->venueAddress || null === $is->venueName || $line->was->venueName === $is->venueName) {
                continue;
            }

            return $is->venueAddress;
        }

        return null;
    }

    private function venueLine(ToldDetails $was, ToldDetails $is, string $locale): string
    {
        [$old, $new, $key] = VenueChange::sides($was->venue(), $is->venue());

        return $this->trans($key, ['new' => $new ?? '', 'old' => $old ?? ''], $locale);
    }

    private function days(ToldDetails $told, string $locale, bool $sms): string
    {
        $first = new DateTimeImmutable($told->firstDay, new DateTimeZone('UTC'));
        $last = new DateTimeImmutable($told->lastDay, new DateTimeZone('UTC'));
        $full = $sms ? 'dMMM' : 'EEEdMMM';
        $locale = SupportedLocales::dates($locale);
        $separator = $sms ? ' - ' : ' – ';
        $days = $this->formatted($last, $full, $locale);

        if ($told->isMultiDay()) {
            // PHP Intl has no formatRange, so format the two endpoints with locale patterns.
            $sameMonth = $first->format('Y-m') === $last->format('Y-m');
            $short = $sms ? 'd' : 'EEEd';
            $days = $this->formatted($first, $sameMonth ? $short : $full, $locale) . $separator . $days;
        }

        if (!$sms || !SmsSegmentCounter::count(PlainPunctuation::of($days))->unicode) {
            return $days;
        }

        $to = $this->formatted($last, 'ddMM', $locale);

        return $told->isMultiDay() ? $this->formatted($first, 'ddMM', $locale) . $separator . $to : $to;
    }

    private function formatted(DateTimeImmutable $at, string $skeleton, string $locale): string
    {
        $pattern = IntlDatePatternGenerator::create($locale)?->getBestPattern($skeleton) ?: $skeleton;
        $formatter = IntlDateFormatter::create($locale, IntlDateFormatter::NONE, IntlDateFormatter::NONE, 'UTC', null, $pattern);

        return $formatter?->format($at) ?: $at->format('Y-m-d');
    }

    /**
     * @param list<ChangeLine> $lines
     *
     * @return list<string>
     */
    private static function kindsOf(array $lines): array
    {
        return Vec\unique(Vec\map($lines, static fn (ChangeLine $line): string => Iter\contains(ChangeLine::FIELDS, $line->kind) ? 'details' : $line->kind));
    }

    private function hostsOf(Event $event, string $locale): string
    {
        return [] === $event->getHosts() ? $event->getOrganisation()->getName() : $this->guestReplyWording->names(Vec\values($event->getHosts()), $locale);
    }

    private function origin(): string
    {
        return Str\trim_right($this->webOrigin, '/');
    }

    /** @param array<string, string> $parameters */
    private function trans(string $key, array $parameters, string $locale): string
    {
        return $this->translator->trans($key, $parameters, 'messages', $locale);
    }
}
