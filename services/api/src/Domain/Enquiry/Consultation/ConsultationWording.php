<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Consultation;

use App\Domain\User\TimeZone\AccountTimeZone;
use App\Entity\Consultation;
use App\Entity\User;
use App\Locale\SupportedLocales;
use App\Locale\TwoDigitHour;
use DateTimeImmutable;
use DateTimeZone;
use IntlDateFormatter;
use Psl\Str;
use Psl\Vec;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Contracts\Translation\TranslatorInterface;

/** A consultation's times as its leader reads them, in their own zone, and the email around a notice: never the client's phone or email. */
final readonly class ConsultationWording
{
    public function __construct(
        private TranslatorInterface $translator,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
    }

    public function dayAndTime(Consultation $consultation, ?User $reader, string $locale): string
    {
        return $this->formatted($consultation->getStartsAt(), self::zoneOf($consultation, $reader), 'EEEEdMMMHHmm', 'EEEE d MMM HH:mm', $locale);
    }

    public function time(Consultation $consultation, ?User $reader, string $locale): string
    {
        return $this->formatted($consultation->getStartsAt(), self::zoneOf($consultation, $reader), 'HHmm', 'HH:mm', $locale);
    }

    /** Where, or the link, when it has one. */
    public function place(Consultation $consultation): ?string
    {
        return $consultation->getWhere() ?? $consultation->getLink();
    }

    /** `$tells` opens the page at the consultation with Tell {client} offered, as a move or a cancel does (sc-37133). */
    public static function path(Consultation $consultation, bool $tells = false): string
    {
        $page = '/app/enquiries/' . $consultation->getEnquiry()->getId()->toRfc4122();

        return $tells ? $page . '?tell=' . $consultation->getId()->toRfc4122() : $page;
    }

    /** @param list<string> $lines */
    public function email(string $title, array $lines, Consultation $consultation, string $locale, bool $tells = false): string
    {
        $origin = Str\trim_right($this->webOrigin, '/');

        return Str\join([
            $title,
            ...([] === $lines ? [] : ['', ...$lines]),
            '',
            $this->trans('consultation_notice.email.link', ['label' => $this->trans('consultation_notice.email.open', [], $locale), 'url' => $origin . self::path($consultation, $tells)], $locale),
            '',
            $this->trans('consultation_notice.email.footer', ['organisation' => $consultation->getOrganisation()->getName()], $locale),
            $this->trans('consultation_notice.email.link', ['label' => $this->trans('consultation_notice.email.settings', [], $locale), 'url' => $origin . '/app/account/notifications'], $locale),
        ], "\n");
    }

    /** @param array<string, mixed> $parameters */
    public function trans(string $key, array $parameters, string $locale): string
    {
        return $this->translator->trans($key, $parameters, 'messages', $locale);
    }

    /** @return list<string> */
    public function placeLines(Consultation $consultation): array
    {
        return Vec\filter_nulls([$this->place($consultation)]);
    }

    private static function zoneOf(Consultation $consultation, ?User $reader): DateTimeZone
    {
        return new DateTimeZone(AccountTimeZone::canonical($reader?->getTimezone() ?? '') ?? $consultation->getTimeZone());
    }

    private function formatted(DateTimeImmutable $at, DateTimeZone $zone, string $skeleton, string $fallback, string $locale): string
    {
        $dates = SupportedLocales::dates($locale);
        $formatter = IntlDateFormatter::create($dates, IntlDateFormatter::NONE, IntlDateFormatter::NONE, $zone, null, TwoDigitHour::best($dates, $skeleton, $fallback));
        $wall = $at->setTimezone($zone);

        return $formatter?->format($at) ?: $wall->format('l j M H:i');
    }
}
