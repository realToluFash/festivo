<?php

declare(strict_types=1);

namespace App\Domain\Marketing\Controller;

use App\Domain\Marketing\FrontPageCard;
use App\Http\Access\Policy\PublicAccess;
use App\Locale\Listener\RequestLocaleListener;
use App\Locale\SupportedLocales;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

final readonly class FrontPageCardController
{
    public function __construct(
        private FrontPageCard $frontPageCard,
    ) {
    }

    /** Asked by the web's nginx as it serves `/` (sc-182343), with only the fetch's Accept-Language. */
    #[Route('/api/front-page/card', name: 'front_page_card', methods: ['GET'])]
    #[PublicAccess]
    public function card(Request $request): Response
    {
        $language = $request->attributes->get(RequestLocaleListener::ATTRIBUTE);

        return new Response($this->frontPageCard->head(\is_string($language) ? $language : SupportedLocales::DEFAULT), headers: [
            'Content-Type' => 'text/html; charset=utf-8',
            'Cache-Control' => 'no-store',
            'Vary' => 'Accept-Language',
            'X-Robots-Tag' => 'noindex, nofollow',
        ]);
    }
}
