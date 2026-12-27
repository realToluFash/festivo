<?php

declare(strict_types=1);

namespace App\Domain\Budget\Http;

use App\Domain\Budget\Reminder\PaymentReminders;
use App\Domain\Budget\Share\ShareLinkRules;
use App\Entity\BudgetLine;
use App\Entity\BudgetShareLink;
use App\Entity\Event;
use App\Entity\Payer;
use App\Enum\CostCategory;
use App\Locale\FormerMember;
use App\Repository\BudgetLineRepository;
use App\Repository\BudgetShareLinkRepository;
use App\Repository\PayerRepository;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/**
 * An event's share links as its organiser reads them (sc-94).
 *
 * @phpstan-type ShareLinkRead array{id: string, scope: string, category: ?string, payer: ?array{id: string, name: string}, endsOn: ?string, passphrase: bool, opens: int, lastOpenedAt: ?string, createdBy: string, createdAt: string, revokedAt: ?string, live: bool}
 */
final readonly class ShareLinksSerialiser
{
    public function __construct(
        private BudgetShareLinkRepository $budgetShareLinkRepository,
        private BudgetLineRepository $budgetLineRepository,
        private PayerRepository $payerRepository,
        private ClockInterface $clock,
        private FormerMember $formerMember,
    ) {
    }

    /** @return array{timeZone: string, today: string, categories: list<string>, payers: list<array{id: string, name: string}>, links: list<ShareLinkRead>} */
    public function sharing(Event $event): array
    {
        $today = PaymentReminders::today($event, $this->clock->now());
        $lines = $this->budgetLineRepository->findOnEvent($event);

        return [
            'timeZone' => $event->getTimeZone(),
            'today' => $today,
            'categories' => Vec\map(
                Vec\filter(CostCategory::cases(), static fn (CostCategory $category): bool => Iter\any($lines, static fn (BudgetLine $line): bool => $line->getCategory() === $category)),
                static fn (CostCategory $category): string => $category->value,
            ),
            'payers' => Vec\map($this->payerRepository->findOnEvent($event), static fn (Payer $payer): array => ['id' => $payer->getId()->toRfc4122(), 'name' => $payer->getName()]),
            'links' => Vec\map($this->budgetShareLinkRepository->findOnEvent($event), fn (BudgetShareLink $link): array => $this->link($link, $today)),
        ];
    }

    /** @return ShareLinkRead */
    public function one(BudgetShareLink $link): array
    {
        return $this->link($link, PaymentReminders::today($link->getEvent(), $this->clock->now()));
    }

    /** @return ShareLinkRead */
    private function link(BudgetShareLink $link, string $today): array
    {
        $payer = $link->getPayer();

        return [
            'id' => $link->getId()->toRfc4122(),
            'scope' => $link->getScope()->value,
            'category' => $link->getCategory()?->value,
            'payer' => null === $payer ? null : ['id' => $payer->getId()->toRfc4122(), 'name' => $payer->getName()],
            'endsOn' => $link->getEndsOn()?->format('Y-m-d'),
            'passphrase' => null !== $link->getPassphraseHash(),
            'opens' => $link->getOpens(),
            'lastOpenedAt' => $link->getLastOpenedAt()?->format(\DATE_ATOM),
            'createdBy' => $this->formerMember->named($link->getCreatedByName()) ?? '',
            'createdAt' => $link->getCreatedAt()->format(\DATE_ATOM),
            'revokedAt' => $link->getRevokedAt()?->format(\DATE_ATOM),
            'live' => ShareLinkRules::opens($link, $today),
        ];
    }
}
