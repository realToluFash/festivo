<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Terms\Controller;

use App\Domain\Organisation\Terms\TermsInForce;
use App\Http\Access\Policy\PublicAccess;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;

/** Signed out too: whether the Terms are published decides what /terms shows (sc-150305) and whether founding an organisation accepts them (sc-150522). */
#[PublicAccess]
final readonly class TermsController
{
    public function __construct(
        private TermsInForce $termsInForce,
    ) {
    }

    #[Route('/api/terms', name: 'terms_in_force', methods: ['GET'])]
    public function __invoke(): JsonResponse
    {
        return new JsonResponse([
            'effectiveOn' => $this->termsInForce->effectiveOn?->format('Y-m-d'),
        ]);
    }
}
