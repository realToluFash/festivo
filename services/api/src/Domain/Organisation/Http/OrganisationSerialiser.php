<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Http;

use App\Domain\Billing\Contract\ContractCalendar;
use App\Domain\Billing\Contract\ContractStanding;
use App\Domain\Billing\Entitlements;
use App\Domain\Billing\PlanFeatures;
use App\Domain\Billing\StatusChangeEffects;
use App\Domain\Billing\Tax\CountryTable;
use App\Domain\Organisation\SignInRules\SignInRulesEditor;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Enum\Permission;
use App\Enum\PlanFeature;
use App\Enum\SeededRole;
use App\Enum\SubscriptionSource;
use App\Enum\SubscriptionStatus;
use App\Http\Access\Grants;
use App\Repository\SubscriptionRepository;
use App\Repository\TermsAcceptanceRepository;
use DateTimeInterface;
use DateTimeZone;
use Psl\Vec;

final readonly class OrganisationSerialiser
{
    public function __construct(
        private SubscriptionRepository $subscriptionRepository,
        private StatusChangeEffects $statusChangeEffects,
        private ContractStanding $contractStanding,
        private Entitlements $entitlements,
        private PlanFeatures $planFeatures,
        private TermsAcceptanceRepository $termsAcceptanceRepository,
        private CountryTable $countryTable,
    ) {
    }

    /** @return array<string, mixed> */
    public function organisation(Organisation $organisation): array
    {
        $subscription = $this->subscriptionRepository->findCurrentOf($organisation->getId());
        $pastDueSince = SubscriptionStatus::PastDue === $subscription->getStatus() ? $subscription->getPastDueSince() : null;
        $terms = $this->entitlements->of($organisation->getId())->terms;

        return [
            'id' => $organisation->getId()->toRfc4122(),
            'name' => $organisation->getName(),
            'countryCode' => $organisation->getCountryCode(),
            'currency' => $organisation->getCurrency(),
            'timezone' => $organisation->getTimezone(),
            'contactAddress' => $organisation->getContactAddress(),
            'locale' => $organisation->getLocale(),
            'messagesStoppedAt' => $organisation->getMessagesStoppedAt()?->format(DateTimeInterface::ATOM),
            // sc-581: what the plan unlocks is in the plan catalogue (sc-3928); a client shows the lock from this.
            'plan' => $subscription->getPlan()->value,
            'features' => Vec\map($terms->features(), static fn (PlanFeature $feature): string => $feature->value),
            'enquiriesAvailableOn' => $terms->unlocks(PlanFeature::Enquiries)
                ? null
                : $this->planFeatures->availableOn($organisation->getId(), PlanFeature::Enquiries)?->value,
            'subscription' => [
                'status' => $subscription->getStatus()->value,
                'periodEnd' => $subscription->getPeriodEnd()?->format(DateTimeInterface::ATOM),
                // sc-613: a contract is paid by bank transfer, so no banner offers a payment method.
                'invoiced' => SubscriptionSource::Invoice === $subscription->getSource(),
                'retryAt' => $subscription->getRetryAt()?->format(DateTimeInterface::ATOM),
                'readOnlyAt' => null === $pastDueSince
                    ? null
                    : $this->statusChangeEffects->readOnlyAt($subscription, $pastDueSince)?->format(DateTimeInterface::ATOM),
            ],
        ];
    }

    /**
     * @param ?array{at: string, written: string, overdue: bool} $twoFactorDue SignInRules::twoFactorDue()
     * @param list<Permission>                                   $onAnEvent    EventScope::onAnEvent()
     *
     * @return array<string, mixed> a seeded role is named by its key, which each client words itself
     */
    public function membership(Membership $membership, Grants $grants, ?array $twoFactorDue, array $onAnEvent): array
    {
        $role = $membership->getRole();
        $organisation = $membership->getOrganisation();
        $name = static fn (Permission $permission): string => $permission->value;

        $ownersOnly = SeededRole::Owner === $role->getSeededAs() ? ['termsAcceptance' => $this->termsAcceptance($organisation)] : [];

        return $this->organisation($organisation) + $ownersOnly + [
            'role' => [
                'id' => $role->getId()->toRfc4122(),
                'seededAs' => $role->getSeededAs()->value,
            ],
            // The same as GET /api/orgs/{id}/permissions, so a client hides what it cannot use without asking twice.
            'permissions' => Vec\map(Vec\filter($role->getPermissions(), $grants->allows(...)), $name),
            // sc-3901: a page an event role opens, such as the Menu library, is reached the way the API lets the member in.
            'onAnEvent' => Vec\map($onAnEvent, $name),
            // sc-69: what waits on two-factor, and whether only reading is open until Google or Apple is linked.
            'withheldUntilTwoFactor' => Vec\map($grants->withheld(), $name),
            'readOnlyUntilLinked' => $grants->isReadOnly(),
            'withheldUntilLinked' => Vec\map($grants->withheldUntilLinked(), $name),
            // sc-613: the oldest invoice past its due date, which sets the day read-only begins; only billing.read sees the banner, so only they are sent it.
            'overdueInvoice' => $grants->allows(Permission::BillingRead) ? $this->overdueInvoice($organisation) : null,
            'plansSold' => $grants->allows(Permission::BillingRead) ? $this->plansSold($organisation) : null,
            // sc-609: the deadline for two-factor of everyone, while this member has none.
            'twoFactorDue' => $twoFactorDue,
            'signInRules' => [
                ...SignInRulesEditor::rulesOf($organisation),
                'changedAt' => $organisation->getSignInRulesChangedAt()?->format(DateTimeInterface::ATOM),
            ],
        ];
    }

    /** @return ?array{by: ?array{id: string, name: string}, at: string, effectiveOn: string} */
    private function termsAcceptance(Organisation $organisation): ?array
    {
        $acceptance = $this->termsAcceptanceRepository->findOneOf($organisation);

        if (null === $acceptance) {
            return null;
        }

        $accountId = $acceptance->getAccountId();
        $name = $acceptance->getName();

        return [
            'by' => null === $accountId || null === $name ? null : ['id' => $accountId->toRfc4122(), 'name' => $name],
            'at' => $acceptance->getAcceptedAt()->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z'),
            'effectiveOn' => $acceptance->getEffectiveOn()->format('Y-m-d'),
        ];
    }

    private function plansSold(Organisation $organisation): bool
    {
        $account = $this->subscriptionRepository->findCurrentOf($organisation->getId())->getBillingAccount();

        return $this->countryTable->of($account->getCountryCode())->sold;
    }

    /** @return ?array{owed: int, currency: string, dueOn: string, lastDay: string} */
    private function overdueInvoice(Organisation $organisation): ?array
    {
        $invoice = $this->contractStanding->oldestOverdue($organisation);

        return null === $invoice ? null : [
            'owed' => $invoice->getOwed(),
            'currency' => $invoice->getCurrency(),
            'dueOn' => $invoice->getDueOn()->format('Y-m-d'),
            'lastDay' => ContractCalendar::lastDayBeforeReadOnly($invoice->getDueOn())->format('Y-m-d'),
        ];
    }
}
