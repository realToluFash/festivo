<?php

declare(strict_types=1);

namespace App\Domain\Budget\Share;

use App\Domain\Budget\Model\IssuedShareLink;
use App\Domain\Budget\Model\ShareLinkDetails;
use App\Domain\Budget\Reminder\PaymentReminders;
use App\Entity\BudgetShareLink;
use App\Entity\Event;
use App\Entity\Payer;
use App\Entity\User;
use App\Enum\ShareScope;
use App\Repository\BudgetShareLinkRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/**
 * Send to a payer (sc-1300): their live link is the most recent of their share's links that still opens and can be shared again, made here or in sc-94's form. Send again shares it; with none, Send makes one with no passphrase and no end date.
 *
 * @phpstan-type Sending array{state: string, opens: int, lastOpenedAt: ?string, passphrase: bool}
 */
final readonly class PayerSends
{
    public function __construct(
        private BudgetShareLinkRepository $budgetShareLinkRepository,
        private ShareLinkEditor $shareLinkEditor,
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
    ) {
    }

    /** Two presses at once wait on the payer's row, so the second shares the link the first made. */
    public function send(Event $event, Payer $payer, User $by): IssuedShareLink
    {
        return $this->entityManager->wrapInTransaction(function () use ($event, $payer, $by): IssuedShareLink {
            $this->entityManager->refresh($payer, LockMode::PESSIMISTIC_WRITE);
            $live = self::live($this->budgetShareLinkRepository->findForPayer($payer), PaymentReminders::today($event, $this->clock->now()));
            $token = null === $live ? null : $this->shareLinkEditor->tokenOf($live);

            if (null !== $live && null !== $token) {
                return new IssuedShareLink($live, $token, made: false);
            }

            return $this->shareLinkEditor->made($event, new ShareLinkDetails(ShareScope::Payer, null, $payer, null, null), $by);
        });
    }

    /** @return array<string, Sending> by payer id: `never` with no link ever made, `sent` or `opened` for the live link, `ended` once every one has ended */
    public function states(Event $event): array
    {
        $today = PaymentReminders::today($event, $this->clock->now());
        $byPayer = [];

        foreach ($this->budgetShareLinkRepository->findOnEvent($event) as $link) {
            $payerId = ShareScope::Payer === $link->getScope() ? $link->getPayer()?->getId()->toRfc4122() : null;

            if (null !== $payerId) {
                $byPayer[$payerId][] = $link;
            }
        }

        $states = [];

        foreach ($byPayer as $payerId => $links) {
            $live = self::live($links, $today);
            $states[$payerId] = null === $live
                ? ['state' => 'ended', 'opens' => 0, 'lastOpenedAt' => null, 'passphrase' => false]
                : [
                    'state' => 0 === $live->getOpens() ? 'sent' : 'opened',
                    'opens' => $live->getOpens(),
                    'lastOpenedAt' => $live->getLastOpenedAt()?->format(\DATE_ATOM),
                    'passphrase' => null !== $live->getPassphraseHash(),
                ];
        }

        return $states;
    }

    /** @return Sending */
    public static function never(): array
    {
        return ['state' => 'never', 'opens' => 0, 'lastOpenedAt' => null, 'passphrase' => false];
    }

    /**
     * A link made before links kept their seed cannot be shared again, so it is not the payer's live link in either the state or Send.
     *
     * @param list<BudgetShareLink> $links newest first
     */
    private static function live(array $links, string $today): ?BudgetShareLink
    {
        return Iter\first(Vec\filter($links, static fn (BudgetShareLink $link): bool => null !== $link->getSeed() && ShareLinkRules::opens($link, $today)));
    }
}
