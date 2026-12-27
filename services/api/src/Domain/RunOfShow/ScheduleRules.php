<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow;

use App\Domain\Event\LocalTimeResolver;
use App\Domain\RunOfShow\Model\ItemDetails;
use App\Entity\Event;
use App\Entity\ScheduleItem;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Locale\SupportedLocales;
use App\Locale\TwoDigitHour;
use App\Locale\VisibleText;
use DateTimeImmutable;
use DateTimeZone;
use IntlDateFormatter;
use Psl\Regex;
use Psl\Str;
use Symfony\Contracts\Translation\TranslatorInterface;

/** What a schedule item may be (sc-3893), every problem at once and each beside its field; the web form checks the same before sending. */
final readonly class ScheduleRules
{
    /** Vendors load in before the start (sc-3893, Decided 19 Oct). */
    public const int SET_UP_HOURS = 12;

    private const string LOCAL_TIME = '/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/';

    public function __construct(
        private TranslatorInterface $translator,
    ) {
    }

    /** @param array{title: string, startsAt: ?string, lengthMinutes?: ?int, place?: ?string, ownerName?: ?string, ownerRole?: ?string, note?: ?string, fixedTime?: bool, showToGuests?: bool, courseId?: ?string, ...} $body */
    public function details(Event $event, array $body): ItemDetails
    {
        $violations = [];
        $title = Str\trim($body['title']);

        if ('' === $title) {
            $violations[] = $this->violation('title', 'validation.schedule_title_required');
        } elseif (VisibleText::tooLong($title, ScheduleItem::TITLE_MAXIMUM)) {
            $violations[] = $this->violation('title', 'validation.schedule_title_too_long', ['{n}' => VisibleText::length($title), '{max}' => ScheduleItem::TITLE_MAXIMUM]);
        }

        $startsAt = $this->start($event, $body['startsAt'], $violations);
        $length = $body['lengthMinutes'] ?? null;

        if (null !== $length && ($length < 0 || $length > ScheduleItem::LENGTH_MAXIMUM)) {
            $violations[] = $this->violation('lengthMinutes', 'validation.schedule_length_range', ['{max}' => ScheduleItem::LENGTH_MAXIMUM]);
        }

        $place = $this->optional($body['place'] ?? null, 'place', ScheduleItem::PLACE_MAXIMUM, 'validation.schedule_place_too_long', $violations);
        $ownerName = $this->optional($body['ownerName'] ?? null, 'ownerName', ScheduleItem::OWNER_NAME_MAXIMUM, 'validation.schedule_owner_too_long', $violations);
        $ownerRole = $this->optional($body['ownerRole'] ?? null, 'ownerRole', ScheduleItem::OWNER_ROLE_MAXIMUM, 'validation.schedule_role_too_long', $violations);
        $note = $this->optional($body['note'] ?? null, 'note', ScheduleItem::NOTE_MAXIMUM, 'validation.schedule_note_too_long', $violations);

        if ([] !== $violations || null === $startsAt) {
            throw ApiException::validation($violations);
        }

        return new ItemDetails($title, $startsAt, $length, $place, $ownerName, $ownerRole, $note, $body['fixedTime'] ?? false, $body['showToGuests'] ?? false);
    }

    /** A start Undo sends back (sc-3894): refused as the form refuses it, and off the item's own event day too. */
    public function undone(Event $event, string $typed, string $day): DateTimeImmutable
    {
        $violations = [];
        $start = $this->start($event, $typed, $violations);

        if (null !== $start && EventDay::of($start) !== $day) {
            $violations[] = $this->violation('startsAt', 'validation.schedule_start_outside', $this->window($event));
        }

        return [] === $violations && null !== $start ? $start : throw ApiException::validation($violations);
    }

    /** A place among ties Undo sends back: no track holds more items than an event. */
    public function undoneTieOrder(int $sent, string $field = 'tieOrder'): int
    {
        return $sent >= 0 && $sent < ScheduleItem::PER_EVENT_MAXIMUM ? $sent : throw ApiException::validation([$this->violation($field, 'validation.invalid_shape')]);
    }

    /** The first moment an item may start: set-up, before the event's own start. */
    public static function earliest(Event $event): DateTimeImmutable
    {
        return $event->getStartsAt()->modify('-' . self::SET_UP_HOURS . ' hours');
    }

    /** @param list<array{propertyPath: string, message: string, code: string, parameters: array<string, int|string>}> $violations */
    private function start(Event $event, ?string $typed, array &$violations): ?DateTimeImmutable
    {
        $typed = Str\trim($typed ?? '');

        if ('' === $typed) {
            $violations[] = $this->violation('startsAt', 'validation.schedule_start_required');

            return null;
        }

        $value = Regex\matches($typed, self::LOCAL_TIME) ? Str\pad_right($typed, 19, ':00') : '';
        $parsed = DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s', $value, new DateTimeZone('UTC'));

        if (false === $parsed || $parsed->format('Y-m-d\TH:i:s') !== $value) {
            $violations[] = $this->violation('startsAt', 'validation.schedule_start_required');

            return null;
        }

        if (!self::fits($event, $parsed)) {
            $violations[] = $this->violation('startsAt', 'validation.schedule_start_outside', $this->window($event));

            return null;
        }

        return $parsed;
    }

    /** @param DateTimeImmutable $wallClock a start as the event's clock reads it */
    public static function fits(Event $event, DateTimeImmutable $wallClock): bool
    {
        $at = LocalTimeResolver::resolve($wallClock, new DateTimeZone($event->getTimeZone()));

        return $at >= self::earliest($event) && $at <= $event->getEndsAt();
    }

    /** The form's limits on what an item says, for one nobody typed there. */
    public static function withinLimits(string $title, ?int $lengthMinutes, ?string $place, ?string $ownerName, ?string $ownerRole): bool
    {
        return '' !== $title
            && (null === $lengthMinutes || ($lengthMinutes >= 0 && $lengthMinutes <= ScheduleItem::LENGTH_MAXIMUM))
            && !VisibleText::tooLong($title, ScheduleItem::TITLE_MAXIMUM)
            && !VisibleText::tooLong($place ?? '', ScheduleItem::PLACE_MAXIMUM)
            && !VisibleText::tooLong($ownerName ?? '', ScheduleItem::OWNER_NAME_MAXIMUM)
            && !VisibleText::tooLong($ownerRole ?? '', ScheduleItem::OWNER_ROLE_MAXIMUM);
    }

    /** @return array{'{earliest}': string, '{end}': string} the event's times as its form's refusal writes them */
    public function window(Event $event): array
    {
        $zone = new DateTimeZone($event->getTimeZone());

        return ['{earliest}' => $this->written(self::earliest($event), $zone), '{end}' => $this->written($event->getEndsAt(), $zone)];
    }

    /** Day and time on the 24-hour clock, as every time Soirely writes (sc-30243). */
    private function written(DateTimeImmutable $at, DateTimeZone $zone): string
    {
        $dates = SupportedLocales::dates($this->translator->getLocale());
        $pattern = TwoDigitHour::best($dates, 'EEEdMMMHHmm', 'EEE d MMM HH:mm');
        $formatter = IntlDateFormatter::create($dates, IntlDateFormatter::NONE, IntlDateFormatter::NONE, $zone, null, $pattern);

        return $formatter?->format($at) ?: $at->setTimezone($zone)->format('D j M H:i');
    }

    /** @param list<array{propertyPath: string, message: string, code: string, parameters: array<string, int|string>}> $violations */
    private function optional(?string $typed, string $path, int $maximum, string $tooLong, array &$violations): ?string
    {
        $value = Str\trim($typed ?? '');

        if ('' === $value) {
            return null;
        }

        if (VisibleText::tooLong($value, $maximum)) {
            $violations[] = $this->violation($path, $tooLong, ['{n}' => VisibleText::length($value), '{max}' => $maximum]);
        }

        return $value;
    }

    /**
     * @param array<string, int|string> $parameters
     *
     * @return array{propertyPath: string, message: string, code: string, parameters: array<string, int|string>}
     */
    private function violation(string $path, string $key, array $parameters = []): array
    {
        return [
            'propertyPath' => $path,
            'message' => $key,
            'code' => ErrorCode::ValidationFailed->value,
            'parameters' => $parameters,
        ];
    }
}
