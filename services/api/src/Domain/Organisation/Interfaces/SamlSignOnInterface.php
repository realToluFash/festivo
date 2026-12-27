<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Interfaces;

use App\Domain\Organisation\SingleSignOn\Model\SamlOutcome;
use App\Entity\Organisation;
use App\Entity\SsoProvider;
use SensitiveParameter;

/** SP-initiated SAML 2.0 sign-on against an organisation's identity provider (sc-107455). */
interface SamlSignOnInterface
{
    /** @return array{non-empty-string, non-empty-string} the address at the provider to open, and the ID of the request its answer must be in response to */
    public function signInUrl(SsoProvider $provider, #[SensitiveParameter] string $relayState): array;

    /** Soirely's side alone, so the Owner can give it to the provider before anything is saved. */
    public function metadata(Organisation $organisation): string;

    public function read(SsoProvider $provider, #[SensitiveParameter] string $encoded, string $requestId): SamlOutcome;
}
