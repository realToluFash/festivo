<?php

declare(strict_types=1);

namespace App\Domain\Organisation\SingleSignOn\Model;

/** What a SAML response came to: who signed in, the provider's own error, or the check of Soirely's that refused it. */
final readonly class SamlOutcome
{
    private function __construct(
        public ?ProviderAnswer $answer,
        public ?string $providerSaid,
        public ?string $refusedBy,
    ) {
    }

    public static function signedIn(ProviderAnswer $answer): self
    {
        return new self($answer, null, null);
    }

    public static function providerSaid(string $said): self
    {
        return new self(null, $said, null);
    }

    public static function refusedBy(string $check): self
    {
        return new self(null, null, $check);
    }
}
