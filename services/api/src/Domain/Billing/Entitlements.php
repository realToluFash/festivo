<?php

declare(strict_types=1);

namespace App\Domain\Billing;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Model\Entitlement;
use App\Entity\SupportOverride;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use App\Repository\SubscriptionRepository;
use App\Repository\SupportOverrideRepository;
use Psl\Dict;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Cache\CacheInterface;
use Symfony\Contracts\Cache\ItemInterface;

/** The one answer to "what is this organisation entitled to?" (sc-3927): the current subscription's plan, on the catalogue version it was sold on (sc-3928), with support's active overrides lifting it (sc-147454). Never the billing account, never its source. */
final readonly class Entitlements
{
    public const int TTL_SECONDS = 60;

    public function __construct(
        private SubscriptionRepository $subscriptionRepository,
        private SupportOverrideRepository $supportOverrideRepository,
        private CacheInterface $entitlementsCache,
        private Catalogue $catalogue,
        private ClockInterface $clock,
    ) {
    }

    public function of(Uuid $organisationId): Entitlement
    {
        $held = Type\shape([
            'plan' => Type\backed_enum(Plan::class),
            'version' => Type\string(),
            'limits' => Type\optional(Type\dict(Type\string(), Type\uint())),
            'features' => Type\optional(Type\vec(Type\backed_enum(PlanFeature::class))),
        ])->coerce($this->entitlementsCache->get(self::key($organisationId), function (ItemInterface $item) use ($organisationId): array {
            $subscription = $this->subscriptionRepository->findCurrentOf($organisationId);
            $now = $this->clock->now();
            $active = $this->supportOverrideRepository->findActiveOf($organisationId, $now);
            $ttlEndsAt = $now->modify('+' . self::TTL_SECONDS . ' seconds');
            $expires = $ttlEndsAt;
            foreach ($active as $override) {
                if ($override->getEndsAt() < $expires) {
                    $expires = $override->getEndsAt();
                }
            }
            if ($expires < $ttlEndsAt) {
                $item->expiresAt($expires);
            } else {
                $item->expiresAfter(self::TTL_SECONDS);
            }
            $limits = Vec\filter($active, static fn (SupportOverride $override): bool => null !== $override->getLimit());
            $features = Vec\filter($active, static fn (SupportOverride $override): bool => null !== $override->getFeature());

            return [
                'plan' => $subscription->getPlan()->value,
                'version' => $subscription->getCatalogueVersion()->getId()->toRfc4122(),
                'limits' => Dict\from_entries(Vec\map($limits, static fn (SupportOverride $override): array => [$override->getLimit()?->value ?? '', $override->getValue() ?? 0])),
                'features' => Vec\map($features, static fn (SupportOverride $override): string => $override->getFeature()?->value ?? ''),
            ];
        }));

        $terms = $this->catalogue->plansVersion(Uuid::fromString($held['version']))->plan($held['plan']);
        $limits = $held['limits'] ?? [];
        $features = $held['features'] ?? [];

        return new Entitlement([] === $limits && [] === $features ? $terms : $terms->lifted($limits, $features), $features);
    }

    public function forget(Uuid $organisationId): void
    {
        $this->entitlementsCache->delete(self::key($organisationId));
    }

    private static function key(Uuid $organisationId): string
    {
        return 'entitlement.' . $organisationId->toRfc4122();
    }
}
