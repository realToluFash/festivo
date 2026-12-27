<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Assistant;

use App\AI\Tool\ProposalChecker;
use App\Entity\Enquiry;
use App\Entity\Event;
use App\Enum\EventType;
use App\Locale\VisibleText;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Iter;
use Psl\Regex;
use Psl\Str;
use Psl\Str\Grapheme;
use Psl\Vec;

/** New event's rules on what the model proposed (sc-31233): a quote must be in a note that was sent, word for word, spaces aside. */
final class EventFieldProposals
{
    public const array FIELDS = ['name', 'type', 'startsAt', 'endsAt', 'timeZone', 'venueName', 'host'];

    public const int QUOTE_MOST = 200;

    public const int VENUE_NAME_MAXIMUM = 120;

    private const string DAY = '/^\d{4}-\d{2}-\d{2}$/';

    private const string DAY_AND_TIME = '/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/';

    /**
     * @param list<mixed> $proposed
     *
     * @return array{parts: list<array{field: string, value: string, noteId: string, writtenAt: string, quote: string}>, leftOut: list<array{part: mixed, reason: string}>}
     */
    public static function check(array $proposed, Enquiry $enquiry, SentNotes $notes): array
    {
        $parts = [];
        $leftOut = [];

        foreach ($proposed as $one) {
            $part = self::part($one, $notes);

            if (null === $part || Iter\any($parts, static fn (array $kept): bool => $kept['field'] === $part['field'])) {
                $leftOut[] = ['part' => $one, 'reason' => ProposalChecker::INCOMPLETE];

                continue;
            }

            $parts[] = $part;
        }

        $starts = Iter\first(Vec\filter($parts, static fn (array $part): bool => 'startsAt' === $part['field']))['value'] ?? $enquiry->getDate()?->format('Y-m-d');
        $kept = [];

        foreach ($parts as $part) {
            if ('endsAt' === $part['field'] && null !== $starts && self::before($part['value'], $starts)) {
                $leftOut[] = ['part' => $part, 'reason' => ProposalChecker::INCOMPLETE];
            } else {
                $kept[] = $part;
            }
        }

        return ['parts' => $kept, 'leftOut' => $leftOut];
    }

    /** @return ?array{field: string, value: string, noteId: string, writtenAt: string, quote: string} */
    private static function part(mixed $one, SentNotes $notes): ?array
    {
        if (!\is_array($one)) {
            return null;
        }

        $field = $one['field'] ?? null;
        $value = $one['value'] ?? null;
        $noteId = $one['noteId'] ?? '';
        $quote = $one['quote'] ?? '';

        if (!\is_string($field) || !Iter\contains(self::FIELDS, $field) || !\is_string($value) || !\is_string($noteId) || !\is_string($quote)) {
            return null;
        }

        $value = self::value($field, VisibleText::trim($value));

        if (null === $value) {
            return null;
        }

        if ('' === $noteId) {
            return '' === $quote ? ['field' => $field, 'value' => $value, 'noteId' => '', 'writtenAt' => '', 'quote' => ''] : null;
        }

        $note = $notes->named($noteId);
        $quote = VisibleText::trim($quote);

        if (null === $note || '' === $quote || VisibleText::length($quote) > self::QUOTE_MOST || !Str\contains(self::spaced($note->text), self::spaced($quote))) {
            return null;
        }

        return ['field' => $field, 'value' => $value, 'noteId' => $noteId, 'writtenAt' => $note->writtenAt->format(\DATE_ATOM), 'quote' => $quote];
    }

    private static function value(string $field, string $value): ?string
    {
        if ('' === $value) {
            return null;
        }

        return match ($field) {
            'name' => self::cut($value, Event::NAME_MAXIMUM),
            'venueName' => self::cut($value, self::VENUE_NAME_MAXIMUM),
            'host' => self::cut($value, Event::HOST_NAME_MAXIMUM),
            'type' => null === EventType::tryFrom($value) ? null : $value,
            'timeZone' => Iter\contains(DateTimeZone::listIdentifiers(), $value) ? $value : null,
            'startsAt', 'endsAt' => null === self::moment($value) ? null : $value,
            default => null,
        };
    }

    private static function before(string $ends, string $starts): bool
    {
        $timed = Str\contains($ends, 'T') && Str\contains($starts, 'T');

        return $timed ? $ends < $starts : Str\slice($ends, 0, 10) < Str\slice($starts, 0, 10);
    }

    private static function moment(string $value): ?DateTimeImmutable
    {
        $format = match (true) {
            Regex\matches($value, self::DAY) => '!Y-m-d',
            Regex\matches($value, self::DAY_AND_TIME) => '!Y-m-d\TH:i',
            default => null,
        };

        if (null === $format) {
            return null;
        }

        $parsed = DateTimeImmutable::createFromFormat($format, $value, new DateTimeZone('UTC'));

        return false !== $parsed && $parsed->format(Str\strip_prefix($format, '!')) === $value ? $parsed : null;
    }

    /** @param non-negative-int $most */
    private static function cut(string $value, int $most): string
    {
        return VisibleText::length($value) > $most ? VisibleText::trim(Grapheme\slice($value, 0, $most)) : $value;
    }

    private static function spaced(string $text): string
    {
        return Str\trim(Regex\replace($text, '/\s+/u', ' '));
    }
}
