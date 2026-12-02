<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract;

use App\Audit\Auditor;
use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Contract\Exception\InvoiceRefused;
use App\Domain\Billing\Contract\Interfaces\InvoiceProviderInterface;
use App\Domain\Billing\Contract\Model\ContractDetails;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Entity\CatalogueVersion;
use App\Entity\Contract;
use App\Entity\ContractInvoice;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\Actor;
use App\Repository\ContractRepository;
use App\Repository\SubscriptionRepository;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Str;
use Psr\Clock\ClockInterface;

/** Staff putting an organisation on Enterprise by contract (sc-613): the provider issues the term's invoice first, and only once it has is anything saved. */
final readonly class ContractRecorder
{
    public const string SET_UP = 'organisation.contract_set_up';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private SubscriptionRepository $subscriptionRepository,
        private ContractRepository $contractRepository,
        private Catalogue $catalogue,
        private InvoiceProviderInterface $invoiceProvider,
        private ContractTerms $contractTerms,
        private Auditor $auditor,
        private ClockInterface $clock,
    ) {
    }

    /** @throws InvoiceRefused when the provider will not issue the invoice; nothing is saved */
    public function record(Organisation $organisation, User $staff, ContractDetails $details): Contract
    {
        $account = $this->subscriptionRepository->findCurrentOf($organisation->getId())->getBillingAccount();
        $version = $this->entityManager->find(CatalogueVersion::class, $this->catalogue->inForce()->versionId)
            ?? throw new LogicException('The plans version in force is not stored.');
        $before = $this->contractRepository->findCurrentOf($organisation->getId());

        $contract = new Contract(
            $organisation,
            $account,
            $version,
            $details->startsOn,
            $details->endsOn,
            $details->price,
            $account->getCurrency(),
            $details->discountBasisPoints,
            $details->discountReason,
            $details->paymentTerms,
            $details->purchaseOrder,
            $details->billingContacts,
            $staff->getId(),
            $staff->getName(),
            $details->reason,
        );

        $issued = $this->invoiceProvider->issue($contract, $details->amount());
        $issuedOn = ContractCalendar::today($issued->issuedAt, $organisation->getTimezone());

        $this->entityManager->wrapInTransaction(function () use ($contract, $issued, $issuedOn, $before, $staff, $organisation): void {
            $this->entityManager->persist($contract);
            $this->entityManager->persist(new ContractInvoice(
                $contract,
                $issued->ref,
                $issued->total,
                $contract->getCurrency(),
                $issued->issuedAt,
                $issuedOn->modify(Str\format('+%d days', $contract->getPaymentTerms()->days())),
            ));
            $this->invoiceProvider->list($contract, $issued);
            $this->auditor->record(self::SET_UP, PlanChanger::SUBJECT, $organisation->getId(), Actor::Agent, $staff->getId(), $staff->getName(), self::changes($before, $contract));
        });

        if ($contract->getStartsOn() <= ContractCalendar::today($this->clock->now(), $organisation->getTimezone())) {
            $this->contractTerms->start($contract);
        }

        return $contract;
    }

    /** @return array<string, array{0: mixed, 1: mixed}> each value of the term, the one it replaces beside it, and the reason */
    private static function changes(?Contract $before, Contract $after): array
    {
        $values = static fn (?Contract $contract): array => null === $contract ? [] : [
            'startsOn' => $contract->getStartsOn()->format('Y-m-d'),
            'endsOn' => $contract->getEndsOn()->format('Y-m-d'),
            'price' => $contract->getPrice(),
            'currency' => $contract->getCurrency(),
            'catalogueVersion' => $contract->getCatalogueVersion()->getName(),
            'discountBasisPoints' => $contract->getDiscountBasisPoints(),
            'discountReason' => $contract->getDiscountReason(),
            'paymentTerms' => $contract->getPaymentTerms()->value,
            'purchaseOrder' => $contract->getPurchaseOrder(),
            'billingContacts' => $contract->getBillingContacts(),
        ];
        $old = $values($before);
        $changes = [];

        foreach ($values($after) as $field => $value) {
            $changes[$field] = [$old[$field] ?? null, $value];
        }

        $changes['reason'] = [null, $after->getReason()];

        return $changes;
    }
}
