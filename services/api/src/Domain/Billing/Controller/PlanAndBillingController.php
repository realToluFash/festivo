<?php

declare(strict_types=1);

namespace App\Domain\Billing\Controller;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\CoolingOff\CancellationRouteResolver;
use App\Domain\Billing\Credits\CreditPacks;
use App\Domain\Billing\Entitlements;
use App\Domain\Billing\HardLimits;
use App\Domain\Billing\Interfaces\HardLimitsInterface;
use App\Domain\Billing\Meter\CreditLineReader;
use App\Domain\Billing\Meter\MessageRates;
use App\Domain\Billing\Meter\UsageReader;
use App\Domain\Billing\Model\CreditLine;
use App\Domain\Billing\Model\CreditLinesBefore;
use App\Domain\Billing\PlanChange\Contracts;
use App\Domain\Billing\Tax\CountryTable;
use App\Entity\User;
use App\Enum\BillingInterval;
use App\Enum\CatalogueLimit;
use App\Enum\Permission;
use App\Enum\Plan;
use App\Enum\SubscriptionSource;
use App\Enum\SubscriptionStatus;
use App\Enum\UsageKind;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\EventRepository;
use App\Repository\SubscriptionRepository;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/** Plan and billing's cards, one read each, so a card that fails to load fails alone (sc-3934). The payment method is the billing account's read. */
final readonly class PlanAndBillingController
{
    private const int CARD_LINES = 10;
    private const int PAGE_LINES = 50;

    public function __construct(
        private SubscriptionRepository $subscriptionRepository,
        private EventRepository $eventRepository,
        private HardLimitsInterface $hardLimits,
        private Entitlements $entitlements,
        private UsageReader $usageReader,
        private Catalogue $catalogue,
        private ClockInterface $clock,
        private Contracts $contracts,
        private CountryTable $countryTable,
        private CreditPacks $creditPacks,
        private CreditLineReader $creditLineReader,
        private MessageRates $messageRates,
        private Security $security,
        private MembershipDirectoryInterface $membershipDirectory,
        private CancellationRouteResolver $cancellationRouteResolver,
    ) {
    }

    #[Route('/api/orgs/{organisationId}/billing/plan', name: 'orgs_billing_plan', methods: ['GET'])]
    #[InOrganisation(Permission::BillingRead)]
    public function plan(string $organisationId): JsonResponse
    {
        $subscription = $this->subscriptionRepository->findCurrentOf(Uuid::fromString($organisationId));
        $interval = $subscription->getBillingInterval();
        $currency = $subscription->getBillingAccount()->getCurrency();
        $price = null === $interval ? null : $this->catalogue->soldTo($subscription)->plan($subscription->getPlan())->price($currency);

        $paid = $subscription->getPurchasedPrice();
        $amount = match ($interval) {
            BillingInterval::Month => $price?->monthly,
            BillingInterval::Year => $price?->yearly,
            null => null,
        };

        if (null !== $interval && null !== $paid && $paid['currency'] === $currency) {
            $amount = $paid[$interval->value];
        }

        $scheduled = $subscription->getScheduledPlan();
        $scheduledAt = $subscription->getScheduledAt();
        $lastMove = Plan::Solo === $subscription->getPlan()
            ? $this->subscriptionRepository->lastPlanChange($subscription)
            : null;
        $selfServe = $this->contracts->isSelfServe($subscription);
        $user = $this->security->getUser();
        $canCancel = $selfServe
            && SubscriptionSource::Paddle === $subscription->getSource()
            && null !== $interval
            && SubscriptionStatus::Cancelled !== $subscription->getStatus()
            && (Plan::Solo === $subscription->getPlan() || Plan::Agency === $subscription->getPlan())
            && $user instanceof User
            && true === $this->membershipDirectory->grantsIn($user, $subscription->getOrganisation()->getId())?->holds(Permission::BillingManage);

        return new JsonResponse([
            'plan' => $subscription->getPlan()->value,
            'status' => $subscription->getStatus()->value,
            'invoiced' => SubscriptionSource::Invoice === $subscription->getSource(),
            'interval' => $interval?->value,
            'price' => null === $amount ? null : [
                'amount' => $amount,
                'currency' => $currency,
            ],
            'periodEnd' => $subscription->getPeriodEnd()?->format(\DATE_ATOM),
            'timeZone' => $subscription->getOrganisation()->getTimezone(),
            'onContract' => $this->contracts->covers($subscription),
            // A staff-given Enterprise trial, which ends at `periodEnd` (sc-147457).
            'trial' => $this->contracts->isTrial($subscription),
            'awaitsTerm' => $this->contracts->awaitsTerm($subscription),
            'selfServe' => $selfServe,
            'immediateCancellation' => $canCancel ? $this->cancellationRouteResolver->resolve($subscription) : null,
            // Plans are not sold where the provider cannot sell (sc-3940): Free there reads so, with Talk to us in place of Change plan.
            'sold' => $this->countryTable->of($subscription->getBillingAccount()->getCountryCode())->sold,
            'movedFromAgency' => Plan::Agency->value === $lastMove?->getFromValue()
                && Plan::Solo->value === $lastMove?->getToValue(),
            'scheduled' => null === $scheduled || null === $scheduledAt
                    ? null
                    : ['plan' => $scheduled->value, 'at' => $scheduledAt->format(\DATE_ATOM)],
        ]);
    }

    #[Route('/api/orgs/{organisationId}/billing/usage', name: 'orgs_billing_usage', methods: ['GET'])]
    #[InOrganisation(Permission::BillingRead)]
    public function usage(string $organisationId): JsonResponse
    {
        $id = Uuid::fromString($organisationId);
        $organisation = $this->subscriptionRepository->findCurrentOf($id)->getOrganisation();
        $terms = $this->entitlements->of($id)->terms;
        $reading = $this->usageReader->read($id);
        $now = $this->clock->now();
        $allowed = static fn (CatalogueLimit $limit): ?int => $terms->limit($limit)->allowance->amount;
        $metered = static fn (UsageKind $kind): array => [
            'used' => $reading->of($kind)->used,
            'included' => $reading->of($kind)->included->amount,
            'fromCredits' => $reading->of($kind)->fromCredits,
        ];
        // `sent` counts parts or messages beyond the plan, never credits, so it does not share `fromCredits`'s name; the row is the lines' sum (sc-134121).
        $paid = function (UsageKind $kind) use ($id, $reading): array {
            $lines = $this->usageReader->lines($id, $reading->period, $kind);

            return [
                'used' => $reading->of($kind)->used,
                'included' => $reading->of($kind)->included->amount,
                'sent' => Math\sum(Vec\values($lines)),
                'lines' => Vec\map_with_key($lines, static fn (string $line, int $sent): array => ['line' => $line, 'sent' => $sent]),
            ];
        };

        return new JsonResponse([
            'periodStart' => $reading->period->start->format(\DATE_ATOM),
            'periodEnd' => $reading->period->end->format(\DATE_ATOM),
            'timeZone' => $organisation->getTimezone(),
            'liveEvents' => ['used' => $this->eventRepository->countActiveIn($organisation, $now), 'allowed' => $allowed(CatalogueLimit::LiveEvents)],
            'teamSeats' => [
                'used' => $this->hardLimits->seatsUsed($organisation),
                'allowed' => $allowed(CatalogueLimit::TeamSeats),
            ],
            // No plan sets more than the ceiling, so an unlimited plan reads the ceiling (sc-3930).
            'peoplePerEvent' => [
                'largest' => $this->eventRepository->findLargestUnfinishedIn($organisation, $now),
                'allowed' => $allowed(CatalogueLimit::GuestsPerEvent) ?? HardLimits::EVENT_CAPACITY,
                'plan' => null !== $allowed(CatalogueLimit::GuestsPerEvent),
            ],
            'email' => $metered(UsageKind::Email),
            'sms' => $paid(UsageKind::Sms),
            'whatsapp' => $paid(UsageKind::WhatsApp),
            'assistantDrafts' => $metered(UsageKind::AiRequest),
            'storageBytes' => $metered(UsageKind::StorageBytes),
        ]);
    }

    #[Route('/api/orgs/{organisationId}/billing/credits', name: 'orgs_billing_credits', methods: ['GET'])]
    #[InOrganisation(Permission::BillingRead)]
    public function credits(string $organisationId): JsonResponse
    {
        $id = Uuid::fromString($organisationId);
        $upcoming = $this->catalogue->upcomingUnitCosts();
        $rises = null === $upcoming ? [] : $upcoming->risesOver($this->catalogue->unitCosts());

        $subscription = $this->subscriptionRepository->findCurrentOf($id);
        // Read with the balance, so the line that changed it is there when the new balance is.
        $lines = $this->creditLineReader->read($subscription->getBillingAccount()->getId(), $subscription->getOrganisation()->getTimezone(), self::CARD_LINES);

        return new JsonResponse([
            // Never below 0 on any screen (owner, 5 Dec, sc-3932 #127562); a late settle from before sc-127811 is not shown as a debt.
            'balance' => Math\maxva(0, $subscription->getBillingAccount()->getCreditBalance()),
            'currency' => $subscription->getBillingAccount()->getCurrency(),
            // With two or more, the page says the balance is the account's, and the included line names this organisation's own (sc-3944).
            'organisations' => Iter\count($this->subscriptionRepository->findOn($subscription->getBillingAccount())),
            'packs' => $this->creditPacks->offered($subscription),
            'includedEachPeriod' => $this->entitlements->of($id)->terms->limit(CatalogueLimit::Credits)->allowance->amount ?? 0,
            'rise' => null === $upcoming || [] === $rises ? null : [
                'effectiveFrom' => $upcoming->effectiveFrom->format(\DATE_ATOM),
                'units' => $rises,
            ],
            // A loaded WhatsApp card that raises a rate a send would be charged, shown before it applies (sc-149077).
            'whatsAppRise' => $this->messageRates->read()->whatsAppRiseFrom?->format(\DATE_ATOM),
            'timeZone' => $subscription->getOrganisation()->getTimezone(),
            'lines' => Vec\map($lines->lines, self::line(...)),
            'more' => null !== $lines->next,
        ]);
    }

    /** What a message to each country costs now and each change loaded or published for it (sc-149077); changes nothing, so billing.read is enough. */
    #[Route('/api/orgs/{organisationId}/billing/message-rates', name: 'orgs_billing_message_rates', methods: ['GET'])]
    #[InOrganisation(Permission::BillingRead)]
    public function messageRates(string $organisationId): JsonResponse
    {
        $organisation = $this->subscriptionRepository->findCurrentOf(Uuid::fromString($organisationId))->getOrganisation();
        $table = $this->messageRates->read();

        return new JsonResponse([
            'country' => $organisation->getCountryCode(),
            'timeZone' => $organisation->getTimezone(),
            'providerMicroDollarsPerCredit' => $table->providerMicroDollarsPerCredit,
            'rates' => Dict\map($table->rates, static fn (array $rates): array => Dict\map($rates, static fn (array $rate): array => [
                'credits' => $rate['credits'],
                'changes' => Vec\map($rate['changes'], static fn (array $change): array => ['from' => $change['from']->format(\DATE_ATOM), 'credits' => $change['credits']]),
            ])),
            'whatsAppRise' => $table->whatsAppRiseFrom?->format(\DATE_ATOM),
        ]);
    }

    /** All credit entries (sc-99054), 50 lines a page, each page after the line `before` names. */
    #[Route('/api/orgs/{organisationId}/billing/credits/entries', name: 'orgs_billing_credit_entries', methods: ['GET'])]
    #[InOrganisation(Permission::BillingRead)]
    public function creditEntries(Request $request, string $organisationId): JsonResponse
    {
        $asked = Input::query($request, Type\shape(['before' => Type\optional(Type\string())]));
        $subscription = $this->subscriptionRepository->findCurrentOf(Uuid::fromString($organisationId));
        $page = $this->creditLineReader->read($subscription->getBillingAccount()->getId(), $subscription->getOrganisation()->getTimezone(), self::PAGE_LINES, self::before($asked['before'] ?? null));

        return new JsonResponse([
            'timeZone' => $subscription->getOrganisation()->getTimezone(),
            'lines' => Vec\map($page->lines, self::line(...)),
            'next' => null === $page->next ? null : (string) $page->next,
        ]);
    }

    /** @return array{key: string, kind: string, credits: int, at: string, channel: ?string, units: ?int} */
    private static function line(CreditLine $line): array
    {
        return [
            'key' => $line->key,
            'kind' => $line->kind,
            'credits' => $line->credits,
            'at' => $line->at->format(\DATE_ATOM),
            'channel' => $line->channel,
            'units' => $line->units,
        ];
    }

    private static function before(?string $before): ?CreditLinesBefore
    {
        if (null === $before) {
            return null;
        }

        $parts = Str\split($before, '_', 2);
        $at = DateTimeImmutable::createFromFormat('!Y-m-d\\TH:i:s', $parts[0], new DateTimeZone('UTC'));

        if (2 !== Iter\count($parts) || false === $at || '' === $parts[1]) {
            throw ApiException::validation([['propertyPath' => 'before', 'message' => 'billing.credit_entries_before_invalid', 'code' => 'invalid_choice']]);
        }

        return new CreditLinesBefore($at, $parts[1]);
    }
}
