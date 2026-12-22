<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits;

use App\Domain\Billing\Credits\Model\LedgerLine;
use App\Domain\Billing\Credits\Model\PackBalance;
use App\Domain\Billing\Meter\UsageMeter;
use App\Entity\CreditPackAdjustment;
use App\Entity\CreditPackPurchase;
use App\Enum\CreditLedgerKind;
use App\Enum\CreditPackAdjustmentAction;
use App\Enum\CreditPackAdjustmentOutcome;
use App\Repository\CreditPackAdjustmentRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Math;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\Uid\Uuid;

/** A pack's payment returned to its buyer takes back what is unspent of the credits it covers, and one reinstated returns what its reversal took (sc-201663). Inside the webhook's transaction. */
final readonly class PackAdjustments
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private CreditPackAdjustmentRepository $creditPackAdjustmentRepository,
        private CreditLedger $creditLedger,
        private UsageMeter $usageMeter,
        private HeldForCredits $heldForCredits,
        private ClockInterface $clock,
        private LoggerInterface $logger,
    ) {
    }

    /** Taken before the account's row by everything that works out a pack: its payment and its adjustments can arrive together, and before the purchase has a row to lock. */
    public function lock(string $transactionRef): void
    {
        $this->entityManager->getConnection()->executeQuery('SELECT pg_advisory_xact_lock(hashtext(:ref))', ['ref' => $transactionRef]);
    }

    public function hear(CreditPackAdjustment $heard): void
    {
        $this->lock($heard->getTransactionRef());
        $adjustment = $this->creditPackAdjustmentRepository->find($heard->getAdjustmentRef());

        if (null === $adjustment) {
            $adjustment = $heard;
            $this->entityManager->persist($adjustment);
        } elseif ($heard->isReversed() && !$adjustment->isReversed()) {
            $adjustment->setReversed(true);
            $adjustment->setAppliedAt(null);
        }

        $this->entityManager->flush();
        $this->returned($heard);
        $purchase = $this->entityManager->find(CreditPackPurchase::class, $adjustment->getTransactionRef());

        if (null === $purchase) {
            $adjustment->setOutcome(CreditPackAdjustmentOutcome::Unmatched);
            $this->entityManager->flush();
            $this->logger->error('A credit pack Soirely has no purchase for was refunded, reversed or reinstated.', ['adjustment' => $adjustment->getAdjustmentRef(), 'transactionId' => $adjustment->getTransactionRef()]);

            return;
        }

        $this->settle($purchase);
    }

    /** What the provider now says the payment has returned, on every adjustment of it. */
    private function returned(CreditPackAdjustment $heard): void
    {
        foreach ($this->creditPackAdjustmentRepository->findOn($heard->getTransactionRef()) as $one) {
            $one->setReturnedTotal($heard->getReturnedTotal());
            $one->setReturnedTax($heard->getReturnedTax());
        }

        $this->entityManager->flush();
    }

    /** Every adjustment of a paid pack not worked out yet, under {@see lock()}. Reinstatements first, so a reversal delivered after its own reinstatement takes nothing. */
    public function settle(CreditPackPurchase $purchase): void
    {
        $this->entityManager->refresh($purchase);

        if (null === $purchase->getPaidAt()) {
            return;
        }

        $all = $this->creditPackAdjustmentRepository->findOn($purchase->getTransactionRef());
        $applied = Vec\filter($all, static fn (CreditPackAdjustment $one): bool => null !== $one->getAppliedAt());
        $waiting = Vec\filter($all, static fn (CreditPackAdjustment $one): bool => null === $one->getAppliedAt());
        $waiting = Vec\sort_by($waiting, static fn (CreditPackAdjustment $one): int => $one->getAction()->isReinstatement() ? 0 : 1);

        foreach ($waiting as $adjustment) {
            $applied[] = $adjustment;
            $this->apply($purchase, $adjustment, $applied);
            $adjustment->setAppliedAt($this->clock->now());
            $this->entityManager->flush();
        }

        $coverage = PackCover::of($purchase->getCredits(), $all);
        $more = $coverage->credits - $purchase->getCreditsCovered();
        $reversal = Iter\last(Vec\filter($all, static fn (CreditPackAdjustment $one): bool => $one->getAction()->isReversal() && !$one->isReversed()));

        // More confirmed of adjustments already worked out. It goes on the reversal, whose credits a reinstatement gives back.
        if ($more > 0 && null !== $reversal) {
            $purchase->setCreditsCovered($coverage->credits);
            $this->takeBack($purchase, $reversal, $more);
        }

        if ($coverage->overlapUnclear && !$purchase->isOverlapUnclear()) {
            $this->logger->error('A credit pack was refunded and reversed, and the provider has not said how far the two overlap: the larger counts.', [
                'transactionId' => $purchase->getTransactionRef(),
                'adjustments' => Vec\map($all, static fn (CreditPackAdjustment $one): string => $one->getAdjustmentRef()),
            ]);
        }

        $purchase->setOverlapUnclear($coverage->overlapUnclear);
        $this->entityManager->flush();
    }

    /** @param list<CreditPackAdjustment> $inForce */
    private function apply(CreditPackPurchase $purchase, CreditPackAdjustment $adjustment, array $inForce): void
    {
        if (!$adjustment->isComparable()) {
            $adjustment->setOutcome(CreditPackAdjustmentOutcome::Incomparable);
            $this->logger->error('An adjustment of a credit pack cannot be compared with its payment.', ['adjustment' => $adjustment->getAdjustmentRef(), 'transactionId' => $adjustment->getTransactionRef()]);

            return;
        }

        $covered = PackCover::of($purchase->getCredits(), $inForce)->credits;
        $before = $purchase->getCreditsCovered();

        if ($covered > $before) {
            $purchase->setCreditsCovered($covered);
            $this->takeBack($purchase, $adjustment, $covered - $before);
        } elseif ($covered < $before && ($adjustment->getAction()->isReinstatement() || $adjustment->isReversed())) {
            $purchase->setCreditsCovered($covered);
            $this->giveBack($purchase, $adjustment, $covered);
        } elseif (0 === $adjustment->getCredits()) {
            $adjustment->setOutcome(CreditPackAdjustmentOutcome::Unchanged);
        }
    }

    private function takeBack(CreditPackPurchase $purchase, CreditPackAdjustment $adjustment, int $due): void
    {
        $account = $purchase->getBillingAccount();
        $balance = $this->lockAccount($account->getId());
        $spoken = $this->usageMeter->spokenFor($account->getId());
        $pack = $this->balanceOf($purchase, $spoken);
        $taken = Math\maxva(0, Math\minva($due, $pack->unspent, $balance['credit_balance'] - $spoken));

        if ($taken > 0) {
            $kind = CreditPackAdjustmentAction::Refund === $adjustment->getAction() ? CreditLedgerKind::Refunded : CreditLedgerKind::Reversed;
            $this->write($purchase, $adjustment, $kind, -$taken);
            $this->usageMeter->unfund($account->getId());
        }

        $adjustment->setOutcome($adjustment->getCredits() < 0 ? CreditPackAdjustmentOutcome::Deducted : CreditPackAdjustmentOutcome::Unchanged);

        if (null === $balance['closed_at']) {
            return;
        }

        $this->outOfReach($adjustment, Math\minva($due - $taken, $pack->carried - $this->unrecoveredBefore($purchase)));
    }

    private function giveBack(CreditPackPurchase $purchase, CreditPackAdjustment $adjustment, int $covered): void
    {
        $account = $purchase->getBillingAccount();
        $closed = null !== $this->lockAccount($account->getId())['closed_at'];
        $taken = $this->takenFrom($purchase);
        $due = Math\maxva(0, Math\minva($taken['all'] - $covered, $taken['reversed']));

        if ($closed) {
            $this->outOfReach($adjustment, $due);

            return;
        }

        if (0 === $due) {
            $adjustment->setOutcome(CreditPackAdjustmentOutcome::Unchanged);

            return;
        }

        $this->write($purchase, $adjustment, CreditLedgerKind::Restored, $due);
        $adjustment->setOutcome(CreditPackAdjustmentOutcome::Restored);
        $this->heldForCredits->release($account->getId());
    }

    private function outOfReach(CreditPackAdjustment $adjustment, int $credits): void
    {
        $adjustment->setOutcome(CreditPackAdjustmentOutcome::AccountClosed);
        $adjustment->setUnrecovered(Math\maxva(0, $credits));
        $this->logger->error('A credit pack was refunded, reversed or reinstated after its billing account closed.', ['adjustment' => $adjustment->getAdjustmentRef(), 'credits' => $adjustment->getUnrecovered()]);
    }

    private function write(CreditPackPurchase $purchase, CreditPackAdjustment $adjustment, CreditLedgerKind $kind, int $credits): void
    {
        $this->creditLedger->write(
            $purchase->getBillingAccount()->getId(),
            $purchase->getOrganisation()->getId(),
            $kind,
            $credits,
            // A line's reference is written once, and an adjustment takes more when the provider says later that it covers more.
            self::reference($purchase) . $adjustment->getAdjustmentRef() . ($adjustment->getCredits() < 0 && $credits < 0 ? '/' . Uuid::v7()->toRfc4122() : ''),
        );
        $adjustment->setCredits($adjustment->getCredits() + $credits);
    }

    private function balanceOf(CreditPackPurchase $purchase, int $spoken): PackBalance
    {
        $lines = Type\vec(Type\shape(['kind' => Type\backed_enum(CreditLedgerKind::class), 'credits' => Type\int(), 'reference' => Type\string(), 'ends' => Type\nullable(Type\string())]))->coerce(
            $this->entityManager->getConnection()->fetchAllAssociative(
                <<<'SQL'
                    SELECT e.kind, e.credits, e.reference, g.period_end AS ends
                    FROM credit_ledger_entries e
                    LEFT JOIN included_credit_grants g ON e.kind IN ('included', 'lapsed', 'moved') AND g.id::text = split_part(e.reference, '/', 2)
                    WHERE e.billing_account_id = :account
                    ORDER BY e.occurred_at, e.id
                    SQL,
                ['account' => $purchase->getBillingAccount()->getId()->toRfc4122()],
            ),
        );

        return PackReplay::pack(
            $purchase->getTransactionRef(),
            Vec\map($lines, static fn (array $line): LedgerLine => new LedgerLine($line['kind'], $line['credits'], $line['reference'], $line['ends'])),
            $spoken,
        );
    }

    /** @return array{all: int, reversed: int} the credits its adjustments have taken and not returned, and those its reversals took */
    private function takenFrom(CreditPackPurchase $purchase): array
    {
        return Type\shape(['all' => Type\int(), 'reversed' => Type\int()])->coerce($this->entityManager->getConnection()->fetchAssociative(
            <<<'SQL'
                SELECT COALESCE(-SUM(credits), 0)::int AS all, COALESCE(-SUM(credits) FILTER (WHERE kind IN ('reversed', 'restored')), 0)::int AS reversed
                FROM credit_ledger_entries
                WHERE billing_account_id = :account AND starts_with(reference, :pack)
                SQL,
            ['account' => $purchase->getBillingAccount()->getId()->toRfc4122(), 'pack' => self::reference($purchase)],
        ));
    }

    private function unrecoveredBefore(CreditPackPurchase $purchase): int
    {
        $before = 0;

        foreach ($this->creditPackAdjustmentRepository->findOn($purchase->getTransactionRef()) as $one) {
            $before += $one->getUnrecovered();
        }

        return $before;
    }

    private static function reference(CreditPackPurchase $purchase): string
    {
        return PackReplay::PACK . $purchase->getTransactionRef() . '/';
    }

    /** @return array{credit_balance: int, closed_at: ?string} */
    private function lockAccount(Uuid $accountId): array
    {
        return Type\shape(['credit_balance' => Type\int(), 'closed_at' => Type\nullable(Type\string())])->coerce($this->entityManager->getConnection()->fetchAssociative(
            'SELECT credit_balance, closed_at FROM billing_accounts WHERE id = :id FOR UPDATE',
            ['id' => $accountId->toRfc4122()],
        ));
    }
}
