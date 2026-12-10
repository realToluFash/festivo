<?php

declare(strict_types=1);

namespace App\Domain\Budget\Controller;

use App\Domain\Budget\Share\ShareCard;
use App\Http\Access\Policy\PublicAccess;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

final readonly class ShareCardController
{
    public function __construct(
        private ShareCard $shareCard,
    ) {
    }

    /** Asked by the web's nginx as it serves `/b/{token}` (sc-1300), as `/i/{token}` asks for a guest's card. The token comes in a header, so no log keeps it; records nothing, and counts no open. */
    #[Route('/api/budget-shares/card', name: 'budget_shares_card', methods: ['GET'])]
    #[PublicAccess]
    public function card(Request $request): Response
    {
        return new Response($this->shareCard->head($request->headers->get('X-Budget-Share') ?? ''), headers: [
            'Content-Type' => 'text/html; charset=utf-8',
            'Cache-Control' => 'no-store',
            'X-Robots-Tag' => 'noindex, nofollow',
        ]);
    }
}
