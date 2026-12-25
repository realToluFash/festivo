<?php

declare(strict_types=1);

namespace App\Domain\Billing\CoolingOff;

use App\Domain\Billing\Tax\CountryTable;
use App\Entity\Invoice;
use App\Enum\BillingInterval;
use Psl\Iter;
use Psl\Vec;

/** The payments of one subscription that can each open a time to cancel, whichever country each was bought in. */
final readonly class QualifyingPayments
{
    public const string UK = 'GB';

    private const string RENEWAL = 'subscription_recurring';

    /** @var list<Invoice> */
    private array $switches;

    /** @param list<Invoice> $payments oldest first, from the one that started the subscription */
    public function __construct(private array $payments)
    {
        $this->switches = self::yearlySwitches($payments);
    }

    /** @return list<Invoice> oldest first */
    public function all(): array
    {
        $first = Iter\first($this->payments);
        $purchases = Vec\filter($this->payments, fn (Invoice $payment): bool => $payment === $first || Iter\contains($this->switches, $payment));
        $lastEea = Iter\last(Vec\filter($purchases, self::isEea(...)));

        // In the EU and EEA a move to yearly takes the first purchase's place.
        return Vec\filter($this->payments, static fn (Invoice $payment): bool => Iter\contains($purchases, $payment)
            ? !self::isEea($payment) || $payment === $lastEea
            : self::isUkYearlyRenewal($payment));
    }

    /** Whether a move to yearly starts a window outside the EU and EEA is still open on sc-134204. */
    public function isLastUnsettled(): bool
    {
        $last = Iter\last($this->all());

        return null !== $last && !self::isEea($last) && Iter\contains($this->switches, $last);
    }

    public static function isEea(Invoice $payment): bool
    {
        return Iter\contains(CountryTable::EEA, $payment->getPurchaseCountry());
    }

    /** A yearly renewal with no country kept may be one. */
    private static function isUkYearlyRenewal(Invoice $payment): bool
    {
        return self::RENEWAL === $payment->getOrigin()
            && BillingInterval::Year === $payment->getBillingInterval()
            && Iter\contains([self::UK, null], $payment->getPurchaseCountry());
    }

    /** @param list<Invoice> $payments oldest first
     *
     *  @return list<Invoice> */
    private static function yearlySwitches(array $payments): array
    {
        $switches = [];
        $before = null;

        foreach ($payments as $payment) {
            if (BillingInterval::Year === $payment->getBillingInterval() && null !== $before && BillingInterval::Year !== $before->getBillingInterval()) {
                $switches[] = $payment;
            }

            $before = $payment;
        }

        return $switches;
    }
}
