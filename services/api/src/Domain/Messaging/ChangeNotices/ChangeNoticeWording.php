<?php

declare(strict_types=1);

namespace App\Domain\Messaging\ChangeNotices;

use App\Domain\Messaging\GuestMessages\GuestEmailUnsubscribe;
use App\Domain\Messaging\GuestReplies\GuestReplyWording;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Messaging\Sms\Model\SmsFrom;
use App\Domain\Messaging\Sms\PlainPunctuation;
use App\Domain\Messaging\Sms\SmsNoticeText;
use App\Entity\Event;
use App\Entity\Guest;
use App\Enum\GuestChannel;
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
    private const array DETAILS = [ChangeLine::DATE, ChangeLine::START_TIME, ChangeLine::VENUE, ChangeLine::VENUE_ADDED, ChangeLine::VENUE_GONE, ChangeLine::VENUE_ADDRESS_ADDED];

    public function __construct(
        private TranslatorInterface $translator,
        private GuestReplyWording $guestReplyWording,
        private GuestEmailUnsubscribe $guestEmailUnsubscribe,
        private SmsNoticeText $smsNoticeText,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
    }

    /** @param non-empty-list<ChangeLine> $lines */
    public function subject(Event $event, array $lines, string $locale): string
    {
        $kinds = self::kindsOf($lines);
        $key = 1 === Iter\count($kinds) && 'details' !== $kinds[0] ? $kinds[0] : 'details';

        return $this->trans('change_notice.subject.' . $key, ['event' => $event->getName()], $locale);
    }

    /**
     * @param non-empty-list<ChangeLine> $lines
     *
     * @return list<string>
     */
    public function lines(Event $event, array $lines, string $locale, bool $sms = false): array
    {
        $several = Iter\count(self::kindsOf($lines)) > 1;
        $read = [];

        foreach ($lines as $line) {
            if ($several) {
                $read[] = $this->trans('change_notice.item.' . $line->kind, [], $locale);
            }

            $read[] = $this->line($event, $line, $locale, $sms);
        }

        return $read;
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
            ...$this->lines($event, $lines, $locale),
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
        $text = Str\join([
            $hosts . ': ' . PlainPunctuation::of($this->subject($event, $lines, $locale)),
            ...$several ? [] : Vec\map($lines, fn (ChangeLine $line): string => PlainPunctuation::of($this->line($event, $line, $locale, true))),
            $this->trans('change_notice.your_page', ['link' => $link], $locale),
        ], "\n");
        $stopLink = $this->origin() . GuestEmailUnsubscribe::TEXTS_PAGE . ($preview ? '…' : $this->guestEmailUnsubscribe->token($guest->getId(), $event->getOrganisation()->getId(), GuestChannel::Texts));

        return $this->smsNoticeText->ended($text, $locale, $from, $first, $stopLink);
    }

    public function line(Event $event, ChangeLine $line, string $locale, bool $sms = false): string
    {
        $was = $line->was;
        $is = $line->is;

        return match ($line->kind) {
            ChangeLine::DATE => $this->trans($is->isMultiDay() ? 'change_notice.line.dates' : 'change_notice.line.date', ['new' => $this->days($is, $locale, $sms), 'old' => $this->days($was, $locale, $sms)], $locale),
            ChangeLine::START_TIME => $this->trans('change_notice.line.startTime', ['new' => $is->startTime, 'old' => $was->startTime], $locale),
            ChangeLine::VENUE => $this->trans('eventChanges.line.venue', self::venueSides($was, $is), $locale),
            ChangeLine::VENUE_ADDED => $this->trans('eventChanges.line.venueAdded', ['new' => $is->venueName ?? $is->venueAddress ?? ''], $locale),
            ChangeLine::VENUE_GONE => $this->trans('eventChanges.line.venueRemoved', ['old' => $was->venueName ?? $was->venueAddress ?? ''], $locale),
            ChangeLine::VENUE_ADDRESS_ADDED => $this->trans('change_notice.line.venueAddressAdded', ['venue' => $is->venueName ?? '', 'address' => $is->venueAddress ?? ''], $locale),
            default => $this->trans('change_notice.line.' . $line->kind, ['event' => $event->getName()], $locale),
        };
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

    /** @return array{new: string, old: string} */
    private static function venueSides(ToldDetails $was, ToldDetails $is): array
    {
        if (null !== $was->venueName && $was->venueName === $is->venueName) {
            return ['new' => $is->venueAddress ?? '', 'old' => $was->venueAddress ?? ''];
        }

        return ['new' => $is->venueName ?? $is->venueAddress ?? '', 'old' => $was->venueName ?? $was->venueAddress ?? ''];
    }

    /** A text's date has no weekday and a plain hyphen, so it stays GSM-7. */
    private function days(ToldDetails $told, string $locale, bool $sms): string
    {
        $first = new DateTimeImmutable($told->firstDay, new DateTimeZone('UTC'));
        $last = new DateTimeImmutable($told->lastDay, new DateTimeZone('UTC'));
        $full = $sms ? 'dMMM' : 'EEEdMMM';

        if (!$told->isMultiDay()) {
            return $this->formatted($first, $full, $locale);
        }

        $sameMonth = $first->format('Y-m') === $last->format('Y-m');
        $short = $sms ? 'd' : 'EEEd';
        $from = $this->formatted($first, $sameMonth ? $short : $full, $locale);

        return $from . ($sms ? ' - ' : ' – ') . $this->formatted($last, $full, $locale);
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
        return Vec\unique(Vec\map($lines, static fn (ChangeLine $line): string => Iter\contains(self::DETAILS, $line->kind) ? 'details' : $line->kind));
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
