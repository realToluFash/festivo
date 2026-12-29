<?php

declare(strict_types=1);

namespace App\Domain\Billing\Meter;

use App\AI\Exception\DraftingOff;
use App\AI\Interfaces\DraftMeterInterface;
use App\AI\Model\DraftCharge;
use App\AI\Model\Drafting;
use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Meter\Exception\ReservationRefused;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Enum\UsageKind;
use App\Enum\UsageLine;
use App\Repository\SubscriptionRepository;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Math;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

/** Drafting is on exactly when `reserve` would hold one more draft: an included one left, or the credits for one beside what is already held. */
final readonly class AssistantDraftMeter implements DraftMeterInterface
{
    public function __construct(
        private UsageMeter $usageMeter,
        private UsageReader $usageReader,
        private Catalogue $catalogue,
        private UnitPricer $unitPricer,
        private SubscriptionRepository $subscriptionRepository,
        private ManagerRegistry $managerRegistry,
    ) {
    }

    public function drafting(Uuid $organisationId): Drafting
    {
        $reading = $this->usageReader->read($organisationId);
        $drafts = $reading->of(UsageKind::AiRequest);
        $perDraft = $this->unitPricer->in($this->catalogue->unitCosts(), self::draft());
        $free = $reading->creditBalance - $reading->creditsHeld;

        return new Drafting(
            on: null === $drafts->left || $drafts->left > 0 || $perDraft <= $free,
            includedLeft: $drafts->left,
            includedTotal: $drafts->included->amount,
            creditsPerDraft: $perDraft,
            creditsLeft: Math\maxva(0, $free),
            periodEnd: $reading->period->end,
            timeZone: $this->subscriptionRepository->findCurrentOf($organisationId)->getOrganisation()->getTimezone(),
        );
    }

    public function hold(Uuid $organisationId, UsageLine $line = UsageLine::Other): Uuid
    {
        try {
            return $this->usageMeter->reserve($organisationId, self::draft($line))->reservationId;
        } catch (ReservationRefused $e) {
            throw new DraftingOff($this->drafting($organisationId)->backOn(), $e);
        }
    }

    public function charge(Uuid $holdId, Uuid $interactionId): DraftCharge
    {
        $record = $this->usageMeter->settle($holdId, $interactionId->toRfc4122(), self::draft());

        return new DraftCharge($record->getId(), $record->getCreditsTaken(), $record->getIncludedQuantity() > 0);
    }

    /** A tool that failed its flush closed the manager, which is opened again to give the hold back. */
    public function release(Uuid $holdId): void
    {
        if (!Type\instance_of(EntityManagerInterface::class)->coerce($this->managerRegistry->getManager())->isOpen()) {
            $this->managerRegistry->resetManager();
        }

        $this->usageMeter->release($holdId);
    }

    private static function draft(UsageLine $line = UsageLine::Other): MeteredUse
    {
        return new MeteredUse(UsageKind::AiRequest, line: $line);
    }
}
