<?php

declare(strict_types=1);

namespace App\Domain\Budget\Share;

use App\Enum\ShareScope;
use App\Http\LinkTokens;
use App\Repository\BudgetShareLinkRepository;
use Psl\Html;
use Psl\Str;
use SensitiveParameter;
use Symfony\Contracts\Translation\TranslatorInterface;

/**
 * What a chat app shows for a payer's link (sc-1300): no figure and no image, in its maker's language whatever the fetch asks for. Any other link, and one that no longer opens, answers today's head byte for byte, the "never existed" answer.
 */
final readonly class ShareCard
{
    /** The head index.html is served with, as a guest's link that opens nothing answers it (sc-89272). */
    public const string NOTHING = '<title>Soirely</title>';

    public function __construct(
        private BudgetShareLinkRepository $budgetShareLinkRepository,
        private ShareLinkRules $shareLinkRules,
        private TranslatorInterface $translator,
    ) {
    }

    public function head(#[SensitiveParameter] string $token): string
    {
        $link = '' === $token ? null : $this->budgetShareLinkRepository->findOneByTokenHash(LinkTokens::hash($token));

        if (null === $link || ShareScope::Payer !== $link->getScope() || !$this->shareLinkRules->opensNow($link)) {
            return self::NOTHING;
        }

        $language = $link->getLanguage();
        $title = Html\encode_special_characters($this->translator->trans('budget_share_card.title', ['event' => $link->getEvent()->getName()], 'messages', $language));
        $description = Html\encode_special_characters($this->translator->trans('budget_share_card.description', [], 'messages', $language));

        return Str\format(
            '<title>%s</title><meta property="og:title" content="%s"><meta property="og:description" content="%s">',
            $title,
            $title,
            $description,
        );
    }
}
