<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Plan;

use App\Domain\Billing\Catalogue\Model\PlanTerms;
use App\Domain\Billing\Entitlements;
use App\Domain\Organisation\Interfaces\EnterpriseSettingInterface;
use App\Entity\Organisation;
use App\Enum\PlanFeature;
use Psl\Iter;
use Psl\Vec;
use Symfony\Component\DependencyInjection\Attribute\AutowireIterator;

/** Where a setting's rule is asked whether it applies: only while the organisation's entitlement unlocks it, so a downgrade switches it off and keeps it (sc-581). */
final readonly class EnterpriseSettings
{
    /** @param iterable<EnterpriseSettingInterface> $settings */
    public function __construct(
        #[AutowireIterator(EnterpriseSettingInterface::TAG)]
        private iterable $settings,
        private Entitlements $entitlements,
    ) {
    }

    public function inForce(Organisation $organisation, PlanFeature $feature): bool
    {
        return $this->entitlements->of($organisation->getId())->unlocksSetting($feature)
            && Iter\any($this->settings, static fn (EnterpriseSettingInterface $setting): bool => $feature === $setting->feature() && $setting->isConfigured($organisation));
    }

    /** A feature with no setting behind it can always be overridden. */
    public function canBeOverridden(Organisation $organisation, PlanFeature $feature): bool
    {
        return Iter\all($this->settings, static fn (EnterpriseSettingInterface $setting): bool => $feature !== $setting->feature() || $setting->canBeOverridden($organisation));
    }

    /** @return list<PlanFeature> the configured settings `$was` unlocks and `$plan` does not */
    public function switchedOff(Organisation $organisation, PlanTerms $was, PlanTerms $plan): array
    {
        $settings = Vec\filter(
            Vec\values($this->settings),
            static fn (EnterpriseSettingInterface $setting): bool => $was->unlocksSetting($setting->feature()) && !$plan->unlocksSetting($setting->feature()) && $setting->isConfigured($organisation),
        );

        return Vec\map($settings, static fn (EnterpriseSettingInterface $setting): PlanFeature => $setting->feature());
    }
}
