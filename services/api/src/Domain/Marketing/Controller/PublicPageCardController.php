<?php

declare(strict_types=1);

namespace App\Domain\Marketing\Controller;

use App\Domain\Marketing\PublicPageCard;
use App\Http\Access\Policy\PublicAccess;
use App\Locale\Listener\RequestLocaleListener;
use App\Locale\SupportedLocales;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** Asked by the web's nginx as it serves `/` (sc-182343) and `/pricing` (sc-216911), with only the fetch's Accept-Language. */
final readonly class PublicPageCardController
{
    public function __construct(
        private PublicPageCard $publicPageCard,
    ) {
    }

    #[Route('/api/front-page/card', name: 'front_page_card', methods: ['GET'])]
    #[PublicAccess]
    public function frontPage(Request $request): Response
    {
        return self::answer($this->publicPageCard->frontPage(self::language($request)));
    }

    #[Route('/api/pricing/card', name: 'pricing_card', methods: ['GET'])]
    #[PublicAccess]
    public function pricing(Request $request): Response
    {
        return self::answer($this->publicPageCard->pricing(self::language($request)));
    }

    private static function language(Request $request): string
    {
        $language = $request->attributes->get(RequestLocaleListener::ATTRIBUTE);

        return \is_string($language) ? $language : SupportedLocales::DEFAULT;
    }

    private static function answer(string $head): Response
    {
        return new Response($head, headers: [
            'Content-Type' => 'text/html; charset=utf-8',
            'Cache-Control' => 'no-store',
            'Vary' => 'Accept-Language',
            'X-Robots-Tag' => 'noindex, nofollow',
        ]);
    }
}
