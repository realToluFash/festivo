<?php

declare(strict_types=1);

namespace App\Domain\Event;

use App\Domain\Event\Model\Venue;
use App\Domain\Organisation\Regions;
use App\Domain\User\TimeZone\AccountTimeZone;
use App\Entity\Event;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\EventType;
use App\Http\Exception\ApiException;
use App\Locale\VisibleText;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Iter;
use Psl\Regex;
use Psl\Str;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

final readonly class EventRules
{
    private const string LOCAL_TIME = '/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/';

    private const string UTC_TIME = '/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?Z$/';

    public function __construct(
        private TranslatorInterface $translator,
        private VenueResolver $venueResolver,
    ) {
    }

    /**
     * The venue, the arrival note, the hosts and Reply by are checked only when they are in the fields, and are in what this returns only then.
     *
     * @param array{name: ?string, type: ?string, startsAt: ?string, endsAt: ?string, timeZone: string, currency: string, venue?: array{name?: ?string, address?: ?string, addressId?: ?string}|null, arrivalNote?: ?string, hosts?: list<string>, replyBy?: ?string} $fields
     * @param ?string                                                                                                                                                                                                                                                 $held      the event's currency on an edit, which may stay although no longer offered
     * @param ?Venue                                                                                                                                                                                                                                                  $heldVenue the event's venue on an edit, whose address keeps its parts when sent back unchanged
     * @param User                                                                                                                                                                                                                                                    $by        the planner saving, whose pick alone the venue may be saved with
     *
     * @return array{name: string, type: EventType, startsAt: DateTimeImmutable, endsAt: DateTimeImmutable, currency: string, venue?: ?Venue, arrivalNote?: ?string, hosts?: list<string>, replyBy?: ?DateTimeImmutable}
     */
    public function check(array $fields, User $by, ?string $held = null, ?Venue $heldVenue = null, ?DateTimeZone $savedZone = null): array
    {
        $name = Str\trim($fields['name'] ?? '');
        $currency = Str\uppercase(Str\trim($fields['currency']));
        $zoneName = $savedZone?->getName() ?? AccountTimeZone::canonical(Str\trim($fields['timeZone']));
        $zone = null === $zoneName ? null : new DateTimeZone($zoneName);
        $violations = [];

        if ('' === $name) {
            $violations[] = $this->violation('name', 'validation.event_name_required');
        } elseif (VisibleText::tooLong($name, Event::NAME_MAXIMUM)) {
            $violations[] = $this->violation('name', 'validation.event_name_too_long', ['{count}' => (string) Event::NAME_MAXIMUM]);
        }

        $type = EventType::tryFrom($fields['type'] ?? '');

        if (null === $type) {
            $violations[] = $this->violation('type', 'validation.event_type_required');
        }

        $startsAt = $this->scheduleTime($fields['startsAt'], 'startsAt', 'validation.event_start_required', $violations, $zone, null !== $savedZone);
        $endsAt = $this->scheduleTime($fields['endsAt'], 'endsAt', 'validation.event_end_required', $violations, $zone, null !== $savedZone);

        if (null === $zone) {
            $violations[] = $this->violation('timeZone', 'validation.timezone_invalid');
        }

        if ($currency !== $held && !Regions::isCurrency($currency)) {
            $violations[] = $this->violation('currency', 'validation.currency_invalid');
        }

        $venue = Iter\contains_key($fields, 'venue') ? $this->venueResolver->resolve($fields['venue'], $heldVenue, $by) : null;

        if (null !== $venue?->name && VisibleText::tooLong($venue->name, Venue::NAME_MAXIMUM)) {
            $violations[] = $this->violation('venueName', 'validation.event_venue_name_too_long', ['{count}' => (string) Venue::NAME_MAXIMUM]);
        }

        if (null !== $venue?->address && VisibleText::tooLong($venue->address->formatted, Venue::ADDRESS_MAXIMUM)) {
            $violations[] = $this->violation('venueAddress', 'validation.event_venue_address_too_long', ['{count}' => (string) Venue::ADDRESS_MAXIMUM]);
        }

        $note = Iter\contains_key($fields, 'arrivalNote') ? ArrivalNote::saved($fields['arrivalNote']) : null;

        if (null !== $note && VisibleText::tooLong($note, Event::ARRIVAL_NOTE_MAXIMUM)) {
            $violations[] = $this->violation('arrivalNote', 'validation.event_arrival_note_too_long', ['{count}' => (string) Event::ARRIVAL_NOTE_MAXIMUM]);
        }

        $hosts = Iter\contains_key($fields, 'hosts') ? Vec\map($fields['hosts'], self::hostName(...)) : null;

        if (null !== $hosts) {
            $this->checkHosts($hosts, $violations);
        }

        $replyBy = Iter\contains_key($fields, 'replyBy') ? $this->day($fields['replyBy'], $violations) : null;

        if (null !== $zone && null !== $startsAt && null !== $endsAt) {
            if ($endsAt < $startsAt) {
                $violations[] = $this->violation('endsAt', 'validation.event_end_before_start');
            }

            if (null !== $replyBy && $replyBy->format('Y-m-d') >= $startsAt->format('Y-m-d')) {
                $violations[] = $this->violation('replyBy', 'validation.event_reply_by_not_before_start');
            }
        }

        if ([] !== $violations || null === $type || null === $startsAt || null === $endsAt) {
            throw ApiException::validation($violations);
        }

        $checked = ['name' => $name, 'type' => $type, 'startsAt' => $startsAt, 'endsAt' => $endsAt, 'currency' => $currency];

        if (Iter\contains_key($fields, 'venue')) {
            $checked['venue'] = $venue;
        }

        if (Iter\contains_key($fields, 'arrivalNote')) {
            $checked['arrivalNote'] = $note;
        }

        if (null !== $hosts) {
            $checked['hosts'] = $hosts;
        }

        if (Iter\contains_key($fields, 'replyBy')) {
            $checked['replyBy'] = $replyBy;
        }

        return $checked;
    }

    /** A start alone, refused as check() refuses it. */
    public function startsAt(?string $typed, string $timeZone): DateTimeImmutable
    {
        $violations = [];
        $startsAt = $this->wallClock($typed, 'startsAt', 'validation.event_start_required', $violations);

        if (null === $startsAt) {
            throw ApiException::validation($violations);
        }

        return LocalTimeResolver::resolve($startsAt, new DateTimeZone($timeZone));
    }

    /** As typed, with each run of line breaks a single space; packages/domain's hostNameOf does the same. */
    public static function hostName(string $typed): string
    {
        return Str\trim(Regex\replace($typed, '/[\r\n]+/', ' '));
    }

    /**
     * Each name is refused under `hosts[i]`, a repeat on the later of the two rows, compared regardless of case.
     *
     * @param list<string>                                                     $hosts
     * @param list<array{propertyPath: string, message: string, code: string}> $violations
     */
    private function checkHosts(array $hosts, array &$violations): void
    {
        if (Iter\count($hosts) > Event::HOSTS_MAXIMUM) {
            $violations[] = $this->violation('hosts', 'validation.event_hosts_too_many', ['{count}' => (string) Event::HOSTS_MAXIMUM]);
        }

        $seen = [];

        foreach ($hosts as $index => $host) {
            $path = 'hosts[' . $index . ']';
            $length = VisibleText::length($host);
            $folded = Str\lowercase($host);

            if ('' === $host) {
                $violations[] = $this->violation($path, 'validation.event_host_blank');
            } elseif (VisibleText::tooLong($host, Event::HOST_NAME_MAXIMUM)) {
                $violations[] = $this->violation($path, 'validation.event_host_too_long', ['{count}' => (string) Event::HOST_NAME_MAXIMUM, '{length}' => (string) $length]);
            } elseif (Iter\contains_key($seen, $folded)) {
                $violations[] = $this->violation($path, 'validation.event_host_duplicate', ['{name}' => $seen[$folded]]);
            } else {
                $seen[$folded] = $host;
            }
        }
    }

    /**
     * A day as `Y-m-d`, at midnight UTC as a DATE column holds it; null clears it.
     *
     * @param list<array{propertyPath: string, message: string, code: string}> $violations
     */
    private function day(?string $typed, array &$violations): ?DateTimeImmutable
    {
        if (null === $typed) {
            return null;
        }

        $parsed = DateTimeImmutable::createFromFormat('!Y-m-d', Str\trim($typed), new DateTimeZone('UTC'));

        if (false === $parsed || $parsed->format('Y-m-d') !== Str\trim($typed)) {
            $violations[] = $this->violation('replyBy', 'validation.event_reply_by_invalid');

            return null;
        }

        return $parsed;
    }

    /**
     * @param list<array{propertyPath: string, message: string, code: string}> $violations
     */
    private function scheduleTime(?string $typed, string $path, string $missing, array &$violations, ?DateTimeZone $zone, bool $allowUtcInstants): ?DateTimeImmutable
    {
        $value = Str\trim($typed ?? '');
        $utc = $allowUtcInstants && Regex\matches($value, self::UTC_TIME);
        $parsed = $this->wallClock($utc ? Str\strip_suffix($value, 'Z') : $value, $path, $missing, $violations);

        if (null === $parsed || null === $zone) {
            return $parsed;
        }

        return $utc ? $parsed->setTimezone($zone) : LocalTimeResolver::resolve($parsed, $zone);
    }

    /**
     * @param list<array{propertyPath: string, message: string, code: string}> $violations
     */
    private function wallClock(?string $typed, string $path, string $missing, array &$violations): ?DateTimeImmutable
    {
        $typed = Str\trim($typed ?? '');

        if ('' === $typed) {
            $violations[] = $this->violation($path, $missing);

            return null;
        }

        $value = Regex\matches($typed, self::LOCAL_TIME) ? Str\pad_right($typed, 19, ':00') : '';
        $parsed = DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s', $value, new DateTimeZone('UTC'));

        if (false === $parsed || $parsed->format('Y-m-d\TH:i:s') !== $value) {
            $violations[] = $this->violation($path, 'validation.event_time_invalid');

            return null;
        }

        return $parsed;
    }

    /**
     * @param array<string, string> $parameters
     *
     * @return array{propertyPath: string, message: string, code: string}
     */
    private function violation(string $path, string $key, array $parameters = []): array
    {
        return [
            'propertyPath' => $path,
            'message' => $this->translator->trans($key, $parameters),
            'code' => ErrorCode::ValidationFailed->value,
        ];
    }
}
