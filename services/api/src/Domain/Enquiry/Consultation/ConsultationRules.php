<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Consultation;

use App\Domain\Enquiry\EnquiryRules;
use App\Domain\Enquiry\Model\ConsultationFields;
use App\Domain\Event\LocalTimeResolver;
use App\Domain\User\TimeZone\AccountTimeZone;
use App\Enum\ConsultationHow;
use App\Http\Exception\ApiException;
use App\Locale\VisibleText;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Iter;
use Psl\Regex;
use Psl\Str;
use Psl\Vec;

/**
 * @phpstan-type TypedConsultation array{date: ?string, time: ?string, timeZone: string, minutes: int, how: ConsultationHow, where: ?string, link: ?string}
 */
final readonly class ConsultationRules
{
    public const array LENGTHS = [15, 30, 45, 60, 90, 120];
    public const int WHERE_MOST = 200;

    private const int LINK_MOST = 2048;

    public function __construct(
        private EnquiryRules $enquiryRules,
    ) {
    }

    /**
     * A start the clocks skip moves past the jump, and one they pass twice is the first (RFC 5545 §3.3.5), as New event saves one.
     *
     * @param TypedConsultation                                                         $typed
     * @param bool                                                                      $startChanged without it a start gone by stays, so a held one is refused elsewhere and not here
     * @param array<string, array{propertyPath: string, message: string, code: string}> $refused      the caller's own, refused alongside these
     */
    public function check(array $typed, bool $startChanged, DateTimeImmutable $now, array $refused = []): ConsultationFields
    {
        $violations = [];

        $zone = AccountTimeZone::canonical(Str\trim($typed['timeZone']));

        if (null === $zone) {
            $violations['timeZone'] = $this->enquiryRules->violation('timeZone', 'validation.timezone_invalid');
        }

        $date = Str\trim($typed['date'] ?? '');
        $time = Str\trim($typed['time'] ?? '');
        $day = DateTimeImmutable::createFromFormat('!Y-m-d', $date, new DateTimeZone('UTC'));

        if (false === $day || $day->format('Y-m-d') !== $date) {
            $violations['date'] = $this->enquiryRules->violation('date', 'validation.consultation_date_required');
        }

        if (!Regex\matches($time, '/^([01]\d|2[0-3]):[0-5]\d$/')) {
            $violations['time'] = $this->enquiryRules->violation('time', 'validation.consultation_time_required');
        }

        if (!Iter\contains(self::LENGTHS, $typed['minutes'])) {
            $violations['minutes'] = $this->enquiryRules->violation('minutes', 'validation.consultation_length_invalid');
        }

        $where = ConsultationHow::InPerson === $typed['how'] ? VisibleText::trim($typed['where'] ?? '') : '';

        if (VisibleText::tooLong($where, self::WHERE_MOST)) {
            $violations['where'] = $this->enquiryRules->violation('where', 'validation.consultation_where_too_long');
        }

        $link = ConsultationHow::VideoCall === $typed['how'] ? Str\trim($typed['link'] ?? '') : '';

        if ('' !== $link && !self::isHttps($link)) {
            $violations['link'] = $this->enquiryRules->violation('link', 'validation.consultation_link_invalid');
        }

        $startsAt = null;

        if (null !== $zone && !Iter\contains_key($violations, 'date') && !Iter\contains_key($violations, 'time')) {
            $startsAt = LocalTimeResolver::resolve(new DateTimeImmutable($date . 'T' . $time . ':00', new DateTimeZone('UTC')), new DateTimeZone($zone));

            if ($startChanged && $startsAt <= $now) {
                $violations['time'] = $this->enquiryRules->violation('time', 'validation.consultation_start_passed');
            }
        }

        $violations = [...$violations, ...$refused];

        if ([] !== $violations || null === $startsAt || null === $zone) {
            throw ApiException::validation(Vec\values($violations));
        }

        return new ConsultationFields($startsAt, $zone, $typed['minutes'], $typed['how'], '' === $where ? null : $where, '' === $link ? null : $link);
    }

    private static function isHttps(string $link): bool
    {
        if (Str\length($link) > self::LINK_MOST || Regex\matches($link, '/\s/')) {
            return false;
        }

        $parts = \parse_url($link);

        return \is_array($parts) && 'https' === Str\lowercase($parts['scheme'] ?? '') && '' !== ($parts['host'] ?? '');
    }
}
