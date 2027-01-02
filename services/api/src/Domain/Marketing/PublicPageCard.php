<?php

declare(strict_types=1);

namespace App\Domain\Marketing;

use App\Http\LinkHead;
use Psl\Str;
use Symfony\Contracts\Translation\TranslatorInterface;

/** What a chat app shows for a link to the front page (sc-182343) or to Pricing (sc-216911): the approved words in the asked language, over Studio's one image for both pages. */
final readonly class PublicPageCard
{
    public const string IMAGE = '/link-cards/front-page.png';

    public function __construct(
        private string $webOrigin,
        private TranslatorInterface $translator,
    ) {
    }

    public function frontPage(string $language): string
    {
        return $this->head(
            $this->translator->trans('front_page_card.title', [], 'messages', $language),
            $this->translator->trans('front_page_card.description', [], 'messages', $language),
        );
    }

    public function pricing(string $language): string
    {
        return $this->head(
            $this->translator->trans('pricing_card.title', [], 'messages', $language),
            $this->translator->trans('pricing_card.description', [], 'messages', $language),
        );
    }

    private function head(string $title, string $description): string
    {
        $tags = [
            LinkHead::NOTHING,
            LinkHead::meta('og:title', $title),
            LinkHead::meta('og:description', $description),
            LinkHead::meta('og:image', Str\trim_right($this->webOrigin, '/') . self::IMAGE),
            LinkHead::meta('og:image:type', 'image/png'),
            LinkHead::meta('og:image:width', '1200'),
            LinkHead::meta('og:image:height', '630'),
            '<meta name="twitter:card" content="summary_large_image">',
        ];

        return Str\join($tags, '');
    }
}
