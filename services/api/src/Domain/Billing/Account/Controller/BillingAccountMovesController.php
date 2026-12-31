<?php

declare(strict_types=1);

namespace App\Domain\Billing\Account\Controller;

use App\Domain\Billing\Account\BillingAccountMoves;
use App\Domain\Billing\Catalogue\Model\Price;
use App\Entity\BillingAccountMove;
use App\Entity\Subscription;
use App\Entity\User;
use App\Enum\BillingInterval;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\SubscriptionRepository;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/** On this account and Add an organisation (sc-3944): which organisations the billing account pays for, and moving one on or off it at its renewal. */
final readonly class BillingAccountMovesController
{
    public function __construct(
        private Security $security,
        private SubscriptionRepository $subscriptionRepository,
        private BillingAccountMoves $billingAccountMoves,
        private MembershipDirectoryInterface $membershipDirectory,
    ) {
    }

    #[Route('/api/orgs/{organisationId}/billing/account/organisations', name: 'orgs_billing_account_organisations', methods: ['GET'])]
    #[InOrganisation(Permission::BillingRead)]
    public function organisations(string $organisationId): JsonResponse
    {
        $here = $this->subscription($organisationId);
        $account = $here->getBillingAccount();
        $user = $this->user();
        $manages = $this->membershipDirectory->grantsIn($user, $here->getOrganisation()->getId())?->holds(Permission::BillingManage) ?? false;
        $rows = [];

        foreach ($this->billingAccountMoves->paidFor($account) as $subscription) {
            $move = $this->billingAccountMoves->moveOf($subscription);
            $leaving = null !== $move && !$move->isJoin() ? $move : null;
            $rows[] = $this->row($subscription, $here, match (true) {
                null !== $leaving => ['kind' => 'leaves', 'at' => $leaving->getDueAt()?->format(\DATE_ATOM)],
                default => null,
            }, match (true) {
                !$manages => null,
                null !== $leaving => self::sideAsked($leaving, $here) ? 'keep' : null,
                null !== $move, null !== $subscription->getUnconfirmedPurchase() => null,
                $this->billingAccountMoves->othersStay($subscription) => 'paySeparately',
                default => null,
            });
        }

        foreach ($this->billingAccountMoves->joining($account) as $move) {
            $due = $move->getDueAt();
            $rows[] = $this->row(
                $move->getSubscription(),
                $here,
                null === $due ? ['kind' => 'joinsOpen'] : ['kind' => 'joins', 'at' => $due->format(\DATE_ATOM)],
                $manages ? 'cancelJoin' : null,
            );
        }

        return new JsonResponse([
            'currency' => $account->getCurrency(),
            'timeZone' => $here->getOrganisation()->getTimezone(),
            'add' => $manages ? $this->billingAccountMoves->addPlace($here) : 'none',
            'organisations' => $rows,
        ]);
    }

    #[Route('/api/orgs/{organisationId}/billing/account/candidates', name: 'orgs_billing_account_candidates', methods: ['GET'])]
    #[InOrganisation(Permission::BillingManage)]
    public function candidates(string $organisationId): JsonResponse
    {
        $here = $this->subscription($organisationId);
        $account = $here->getBillingAccount();

        return new JsonResponse([
            'organisations' => Vec\map($this->billingAccountMoves->candidates($here, $this->user()), fn (Subscription $subscription): array => [
                'id' => $subscription->getOrganisation()->getId()->toRfc4122(),
                'name' => $subscription->getOrganisation()->getName(),
                'plan' => $subscription->getPlan()->value,
                'open' => BillingAccountMoves::isOpen($subscription),
                'joinsAt' => $this->billingAccountMoves->joinsAt($subscription)?->format(\DATE_ATOM),
                'price' => self::price($subscription, $this->billingAccountMoves->priceOn($subscription, $subscription->getBillingAccount()), $subscription->getBillingAccount()->getCurrency()),
                'priceHere' => self::price($subscription, $this->billingAccountMoves->priceOn($subscription, $account), $account->getCurrency()),
            ]),
        ]);
    }

    #[Route('/api/orgs/{organisationId}/billing/account/organisations', name: 'orgs_billing_account_join', methods: ['POST'])]
    #[InOrganisation(Permission::BillingManage)]
    public function join(Request $request, string $organisationId): JsonResponse
    {
        $body = Input::body($request, Type\shape(['organisationId' => Type\string()]));

        if (!Uuid::isValid($body['organisationId'])) {
            throw new ApiException(ErrorCode::BillingManageRequired, 'billing.account.billing_manage_required');
        }

        $move = $this->billingAccountMoves->join($this->subscription($organisationId), Uuid::fromString($body['organisationId']), $this->user());
        $due = $move?->getDueAt();

        return new JsonResponse([
            'line' => match (true) {
                null === $move => null,
                null === $due => ['kind' => 'joinsOpen'],
                default => ['kind' => 'joins', 'at' => $due->format(\DATE_ATOM)],
            },
        ], Response::HTTP_CREATED);
    }

    #[Route('/api/orgs/{organisationId}/billing/account/organisations/{otherId}/join', name: 'orgs_billing_account_join_cancel', methods: ['DELETE'])]
    #[InOrganisation(Permission::BillingRead)]
    public function cancelJoin(string $organisationId, string $otherId): Response
    {
        $this->billingAccountMoves->cancelJoin($this->subscription($organisationId), $this->other($otherId), $this->user());

        return new Response(null, Response::HTTP_NO_CONTENT);
    }

    #[Route('/api/orgs/{organisationId}/billing/account/organisations/{otherId}/leave', name: 'orgs_billing_account_leave', methods: ['POST'])]
    #[InOrganisation(Permission::BillingRead)]
    public function paySeparately(string $organisationId, string $otherId): JsonResponse
    {
        $move = $this->billingAccountMoves->paySeparately($this->subscription($organisationId), $this->other($otherId), $this->user());

        return new JsonResponse(['at' => $move?->getDueAt()?->format(\DATE_ATOM)]);
    }

    #[Route('/api/orgs/{organisationId}/billing/account/organisations/{otherId}/leave', name: 'orgs_billing_account_keep', methods: ['DELETE'])]
    #[InOrganisation(Permission::BillingRead)]
    public function keep(string $organisationId, string $otherId): Response
    {
        $this->billingAccountMoves->keep($this->subscription($organisationId), $this->other($otherId), $this->user());

        return new Response(null, Response::HTTP_NO_CONTENT);
    }

    /** Keep it on this account is the side that asked's: the leaving organisation when it asked for itself, any other when one of them did. */
    private static function sideAsked(BillingAccountMove $move, Subscription $here): bool
    {
        $leaving = $move->getSubscription()->getOrganisation()->getId();
        $hereId = $here->getOrganisation()->getId();

        return $move->getChosenFrom()->getId()->equals($leaving) ? $hereId->equals($leaving) : !$hereId->equals($leaving);
    }

    /**
     * @param ?array<string, ?string> $line
     *
     * @return array<string, mixed>
     */
    private function row(Subscription $subscription, Subscription $here, ?array $line, ?string $action): array
    {
        return [
            'id' => $subscription->getOrganisation()->getId()->toRfc4122(),
            'name' => $subscription->getOrganisation()->getName(),
            'plan' => $subscription->getPlan()->value,
            'here' => $subscription->getId()->equals($here->getId()),
            // Pay separately's question names the renewal before anything is chosen.
            'renews' => $subscription->getPeriodEnd()?->format(\DATE_ATOM),
            'line' => $line,
            'action' => $action,
        ];
    }

    /** @return ?array{amount: int, currency: string, interval: string} */
    private static function price(Subscription $subscription, ?Price $price, string $currency): ?array
    {
        $interval = $subscription->getBillingInterval();

        return null === $price || null === $interval ? null : [
            'amount' => BillingInterval::Year === $interval ? $price->yearly : $price->monthly,
            'currency' => $currency,
            'interval' => $interval->value,
        ];
    }

    private function subscription(string $organisationId): Subscription
    {
        return $this->subscriptionRepository->findCurrentOf(Uuid::fromString($organisationId));
    }

    private function other(string $otherId): Uuid
    {
        return Uuid::isValid($otherId) ? Uuid::fromString($otherId) : throw ApiException::notFound('access.not_found');
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated);
    }
}
