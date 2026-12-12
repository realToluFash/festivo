<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Terms;

use App\Domain\Organisation\Terms\Exception\TermsEffectiveDateMalformed;
use DateTimeImmutable;
use DateTimeZone;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** The effective date the owner gave the Terms in force (sc-28982's "Last updated"); null while they are not published (sc-150305). Malformed refuses to start. */
final readonly class TermsInForce
{
    public ?DateTimeImmutable $effectiveOn;

    /** @throws TermsEffectiveDateMalformed */
    public function __construct(
        #[Autowire('%env(default::TERMS_EFFECTIVE_DATE)%')]
        ?string $effectiveDate,
    ) {
        $this->effectiveOn = self::date($effectiveDate);
    }

    public function isPublished(): bool
    {
        return null !== $this->effectiveOn;
    }

    /** @throws TermsEffectiveDateMalformed */
    private static function date(?string $value): ?DateTimeImmutable
    {
        if (null === $value || '' === $value) {
            return null;
        }

        $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value, new DateTimeZone('UTC'));

        if (false === $date || $date->format('Y-m-d') !== $value) {
            throw new TermsEffectiveDateMalformed($value);
        }

        return $date;
    }
}
