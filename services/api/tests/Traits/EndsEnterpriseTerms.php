<?php

declare(strict_types=1);

namespace App\Tests\Traits;

use App\Domain\Billing\Contract\Command\RunContractsCommand;
use App\Domain\Billing\Contract\ContractTerms;
use App\Domain\Billing\Credits\CreditLedger;
use App\Domain\Billing\Credits\IncludedCredits;
use App\Domain\Billing\Trial\Command\RunTrialsCommand;
use App\Domain\Billing\Trial\EnterpriseTrials;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Contract;
use App\Entity\Organisation;
use App\Entity\Subscription;
use App\Entity\User;
use App\Enum\PaymentTerms;
use App\Repository\SubscriptionRepository;
use DateTimeImmutable;
use Psl\Type;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\BufferedOutput;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\Uid\Uuid;

/**
 * An organisation on Enterprise from 11 December 2026, by a trial that runs out on 10 January 2027 or a contract that ends early on 31 December.
 *
 * @phpstan-require-extends \App\Tests\ApiTestCase
 */
trait EndsEnterpriseTerms
{
    use ClockSensitiveTrait;
    use OffersEnterpriseTrials;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;
    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();

        self::mockTime(new DateTimeImmutable('2026-12-11T10:42:00Z'));
        self::offerEnterpriseTrialsNow();
        $this->owner = self::service(UserRegistrar::class)->register('owner@casalumen.test', 'Funmi Adeyemi', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Casa Lumen', 'GB', 'Europe/London');
        self::em()->flush();
    }

    private function startTrial(): void
    {
        self::service(EnterpriseTrials::class)->start($this->organisation(), $this->owner(), 'Pilot agreed with Julien.');
        self::em()->clear();
        self::service(IncludedCredits::class)->bringUpToDate();
        self::em()->clear();
    }

    /** A year's term from 12 December, replaced on the 20th by one whose last day is 31 December. */
    private function startContractEndingEarly(): Uuid
    {
        self::mockTime(new DateTimeImmutable('2026-12-12T09:00:00Z'));
        $this->startContract('2026-12-12', '2027-12-11');
        self::service(IncludedCredits::class)->bringUpToDate();
        self::mockTime(new DateTimeImmutable('2026-12-20T09:00:00Z'));

        return $this->startContract('2026-12-20', '2026-12-31');
    }

    private function startContract(string $startsOn, string $endsOn): Uuid
    {
        $contract = $this->saveContract($startsOn, $endsOn);
        self::service(ContractTerms::class)->start($contract);
        self::em()->clear();

        return $contract->getId();
    }

    private function saveContract(string $startsOn, string $endsOn): Contract
    {
        $subscription = $this->subscription();
        $contract = new Contract(
            $subscription->getOrganisation(),
            $subscription->getBillingAccount(),
            $subscription->getCatalogueVersion(),
            new DateTimeImmutable($startsOn),
            new DateTimeImmutable($endsOn),
            249000,
            $subscription->getBillingAccount()->getCurrency(),
            null,
            null,
            PaymentTerms::Net30,
            null,
            ['finance@casalumen.test'],
            $this->owner->getId(),
            'Ana Lima',
            'Agreed with Funmi.',
        );
        self::em()->persist($contract);
        self::em()->flush();

        return $contract;
    }

    private function runTrialsAt(string $moment): void
    {
        self::mockTime(new DateTimeImmutable($moment));
        self::assertSame(0, self::service(RunTrialsCommand::class)(new SymfonyStyle(new ArrayInput([]), new BufferedOutput())));
        self::em()->clear();
    }

    private function runContractsAt(string $moment): void
    {
        self::mockTime(new DateTimeImmutable($moment));
        self::assertSame(0, self::service(RunContractsCommand::class)(new SymfonyStyle(new ArrayInput([]), new BufferedOutput())));
        self::em()->clear();
    }

    private function renewAt(string $moment): void
    {
        self::mockTime(new DateTimeImmutable($moment));
        self::service(IncludedCredits::class)->bringUpToDate();
        self::em()->clear();
    }

    private function use(int $credits): void
    {
        if (0 === $credits) {
            return;
        }

        $account = $this->subscription()->getBillingAccount()->getId();
        self::em()->getConnection()->transactional(fn () => self::service(CreditLedger::class)->used($account, $this->organisation->getId(), $credits, 'usage/' . Uuid::v7()->toRfc4122()));
    }

    private function owner(): User
    {
        return self::em()->find(User::class, $this->owner->getId()) ?? self::fail('The owner is gone.');
    }

    private function organisation(): Organisation
    {
        return self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('The organisation is gone.');
    }

    private function subscription(): Subscription
    {
        self::em()->clear();

        return self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId());
    }

    private function balance(): int
    {
        return Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT credit_balance FROM billing_accounts WHERE id = ?', [$this->subscription()->getBillingAccount()->getId()->toRfc4122()]));
    }

    private function openUntil(): string
    {
        return Type\string()->coerce(self::em()->getConnection()->fetchOne('SELECT period_end FROM included_credit_grants WHERE organisation_id = ? AND lapsed_at IS NULL', [$this->organisation->getId()->toRfc4122()]));
    }

    /** @return list<array{0: string, 1: int}> */
    private function ledger(): array
    {
        return Type\vec(Type\shape([0 => Type\string(), 1 => Type\int()]))->coerce(self::em()->getConnection()->fetchAllNumeric('SELECT kind, credits FROM credit_ledger_entries ORDER BY id'));
    }
}
