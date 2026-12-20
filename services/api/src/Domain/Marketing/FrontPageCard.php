<?php

declare(strict_types=1);

namespace App\Domain\Marketing;

use App\Http\LinkHead;
use Psl\Html;
use Psl\Str;
use Symfony\Contracts\Translation\TranslatorInterface;

/** What a chat app shows for a link to the front page (sc-182343): the approved headline and line in the asked language, over Studio's one image for every language. */
final readonly class FrontPageCard
{
    public const string IMAGE = '/link-cards/front-page.png';

    public function __construct(
        private string $webOrigin,
        private TranslatorInterface $translator,
    ) {
    }

    public function head(string $language): string
    {
        $tags = [
            LinkHead::NOTHING,
            self::meta('og:title', $this->translator->trans('front_page_card.title', [], 'messages', $language)),
            self::meta('og:description', $this->translator->trans('front_page_card.description', [], 'messages', $language)),
            self::meta('og:image', Str\trim_right($this->webOrigin, '/') . self::IMAGE),
            self::meta('og:image:type', 'image/png'),
            self::meta('og:image:width', '1200'),
            self::meta('og:image:height', '630'),
            '<meta name="twitter:card" content="summary_large_image">',
        ];

        return Str\join($tags, '');
    }

    private static function meta(string $property, string $content): string
    {
        return Str\format('<meta property="%s" content="%s">', $property, Html\encode_special_characters($content));
    }
}
