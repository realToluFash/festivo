<?php

declare(strict_types=1);

namespace App\Domain\Staff\Link\Text;

use App\Domain\Messaging\Sms\PlainPunctuation;
use App\Domain\Messaging\Sms\SmsNoticeText;
use App\Domain\Messaging\Sms\SmsSegmentCounter;
use App\Domain\Messaging\Sms\SmsSenders;
use Psl\Str;
use Psl\Type;
use Symfony\Contracts\Translation\TranslatorInterface;

/**
 * The text of a person's own link (sc-77904), or of their briefing, which is the same link under other words (sc-95657): one segment, judged on the assembled text with the names in. The first of the event's, the organisation's and the bare wording that fits, the event's name shortened to the most characters that fit before the text falls back from it, then the organisation's. The link is never cut. A first text ends on sc-3946's stop line, inside the one segment when it fits there, else after it: the STOP line as a second part, or the stop link's line, which may make it three.
 */
final readonly class StaffLinkTextWording
{
    public const string WITH_EVENT = 'staff.link_text.with_event';

    public const string WITH_ORGANISATION = 'staff.link_text.with_organisation';

    public const string BARE = 'staff.link_text.bare';

    private const string BRIEFING = 'staff.briefing_text.';

    /** Three full stops, never "…", which would send a GSM-7 text as Unicode. */
    private const string SHORTENED = '...';

    private const string CUT_AT = " \t\n\r,;:-–—.";

    public function __construct(
        private TranslatorInterface $translator,
        private SmsNoticeText $smsNoticeText,
        private SmsSenders $smsSenders,
    ) {
    }

    /** @param ?string $stopLink the person's own stop link, used where the sender takes no reply: never the staff link, which cannot stop texts */
    public function text(string $event, string $organisation, string $link, string $number, string $locale, bool $first, ?string $stopLink, bool $briefing = false): string
    {
        $from = $this->smsSenders->to($number);
        $ended = fn (string $text): string => $this->smsNoticeText->ended($text, $locale, $from, $first, $stopLink);
        $words =
            /** @param array<string, string> $names */
            fn (string $key, array $names): string => $this->words($briefing ? Str\replace($key, 'staff.link_text.', self::BRIEFING) : $key, $names, $link, $locale);

        return $this->fitted($event, $organisation, $words, $ended)
            ?? $ended($this->fitted($event, $organisation, $words, static fn (string $text): string => $text) ?? $words(self::BARE, []));
    }

    /**
     * @param callable(string, array<string, string>): string $words
     * @param callable(string): string                        $ended
     */
    private function fitted(string $event, string $organisation, callable $words, callable $ended): ?string
    {
        $fits = static fn (string $text): bool => 1 === SmsSegmentCounter::count($ended($text))->parts;
        $event = PlainPunctuation::of($event);
        $organisation = PlainPunctuation::of($organisation);

        $withEvent = $this->longest($event, static fn (string $name): string => $words(self::WITH_EVENT, ['event' => $name, 'organisation' => $organisation]), $fits);
        if (null !== $withEvent) {
            return $ended($withEvent);
        }

        $withOrganisation = $this->longest($organisation, static fn (string $name): string => $words(self::WITH_ORGANISATION, ['organisation' => $name]), $fits);
        if (null !== $withOrganisation) {
            return $ended($withOrganisation);
        }

        $bare = $words(self::BARE, []);

        return $fits($bare) ? $ended($bare) : null;
    }

    /**
     * The wording with the name whole, or cut to the most characters that fit and ended in "..."; null when not one character fits.
     *
     * @param callable(string): string $wording
     * @param callable(string): bool   $fits
     */
    private function longest(string $name, callable $wording, callable $fits): ?string
    {
        if ($fits($wording($name))) {
            return $wording($name);
        }

        for ($length = Str\length($name) - 1; $length >= 1; --$length) {
            $cut = Str\trim_right(Str\slice($name, 0, Type\uint()->coerce($length)), self::CUT_AT);

            if ('' !== $cut && $fits($wording($cut . self::SHORTENED))) {
                return $wording($cut . self::SHORTENED);
            }
        }

        return null;
    }

    /** @param array<string, string> $names */
    private function words(string $key, array $names, string $link, string $locale): string
    {
        return $this->translator->trans($key, [...$names, 'link' => $link], 'messages', $locale);
    }
}
