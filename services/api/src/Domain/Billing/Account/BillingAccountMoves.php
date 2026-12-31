<?php

declare(strict_types=1);

namespace App\Domain\Billing\Account;

use App\Audit\Auditor;
use App\Domain\Billing\Account\Mail\BillingAccountMoveMailer;
use App\Domain\Billing\Account\Model\MoveNotice;
use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\Model\Price;
use App\Domain\Billing\Credits\CreditLedger;
use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\PlanAsk\OwnerAddresses;
use App\Domain\Billing\PlanChange\Contracts;
use App\Domain\Billing\PlanChange\ScheduledChanges;
use App\Domain\Billing\SubscriptionChanger;
use App\Domain\Billing\Tax\CountryTable;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Entity\BillingAccount;
use App\Entity\BillingAccountMove;
use App\Entity\Organisation;
use App\Entity\Subscription;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\BillingAccountMoveKind;
use App\Enum\BillingInterval;
use App\Enum\CreditLedgerKind;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\Plan;
use App\Enum\SubscriptionStatus;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Exception\ApiException;
use App\Repository\BillingAccountMoveRepository;
use App\Repository\MembershipRepository;
use App\Repository\SubscriptionRepository;
use DateTimeImmutable;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Math;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\Uid\Uuid;
use Throwable;

/** One payer, many organisations (sc-3944): each keeps its own plan and limits, and moves on or off an account at its own renewal. */
final readonly class BillingAccountMoves
{
    public const string JOIN_CHOSEN = 'organisation.billing_join_chosen';
    public const string JOIN_CHOSEN_HERE = 'organisation.billing_account_join_chosen';
    public const string JOIN_CANCELLED = 'organisation.billing_join_cancelled';
    public const string JOIN_CANCELLED_HERE = 'organisation.billing_account_join_cancelled';
    public const string JOINED = 'organisation.billing_joined';
    public const string JOINED_HERE = 'organisation.billing_account_joined';
    public const string LEAVE_CHOSEN = 'organisation.billing_leave_chosen';
    public const string LEAVE_CHOSEN_HERE = 'organisation.billing_account_leave_chosen';
    public const string LEAVE_WITHDRAWN = 'organisation.billing_leave_withdrawn';
    public const string LEAVE_WITHDRAWN_HERE = 'organisation.billing_account_leave_withdrawn';
    public const string LEFT = 'organisation.billing_left';
    public const string LEFT_HERE = 'organisation.billing_account_left';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private SubscriptionRepository $subscriptionRepository,
        private BillingAccountMoveRepository $moveRepository,
        private MembershipRepository $membershipRepository,
        private MembershipDirectoryInterface $membershipDirectory,
        private SubscriptionChanger $subscriptionChanger,
        private ScheduledChanges $scheduledChanges,
        private PaymentProviderInterface $paymentProvider,
        private Contracts $contracts,
        private Catalogue $catalogue,
        private CountryTable $countryTable,
        private CreditLedger $creditLedger,
        private OwnerAddresses $ownerAddresses,
        private BillingAccountMoveMailer $mailer,
        private Auditor $auditor,
        private ClockInterface $clock,
        private LoggerInterface $logger,
    ) {
    }

    /** @return list<Subscription> */
    public function paidFor(BillingAccount $account): array
    {
        return $this->subscriptionRepository->findOn($account);
    }

    /** @return list<BillingAccountMove> */
    public function joining(BillingAccount $account): array
    {
        return $this->moveRepository->findJoining($account);
    }

    public function moveOf(Subscription $subscription): ?BillingAccountMove
    {
        return $this->moveRepository->findOf($subscription);
    }

    public function addPlace(Subscription $here): string
    {
        $account = $here->getBillingAccount();

        return match (true) {
            $this->contracts->covers($here) => 'none',
            null === $account->getPaymentMethodType() => 'needsMethod',
            Iter\any($this->paidFor($account), self::open(...)) => 'settleFirst',
            default => 'add',
        };
    }

    public function mayKeep(BillingAccountMove $move, User $user): bool
    {
        $leaving = $move->getSubscription();

        if (self::chosenItself($move)) {
            return $this->manages($user, $leaving->getOrganisation());
        }

        return Iter\any(
            $this->paidFor($move->getBillingAccount()),
            fn (Subscription $other): bool => !$other->getId()->equals($leaving->getId()) && $this->manages($user, $other->getOrganisation()),
        );
    }

    public function mayPaySeparately(Subscription $subscription, BillingAccount $account, User $user): bool
    {
        return $this->manages($user, $subscription->getOrganisation())
            || Iter\any($this->paidFor($account), fn (Subscription $other): bool => $this->manages($user, $other->getOrganisation()));
    }

    public function othersStay(Subscription $subscription): bool
    {
        return Iter\any(
            $this->paidFor($subscription->getBillingAccount()),
            fn (Subscription $other): bool => !$other->getId()->equals($subscription->getId()) && null === $this->moveRepository->findOf($other),
        );
    }

    /** @return list<Subscription> */
    public function candidates(Subscription $here, User $user): array
    {
        $account = $here->getBillingAccount();
        $found = [];

        foreach ($this->membershipRepository->findActiveFor($user) as $membership) {
            $organisation = $membership->getOrganisation();

            if (!$this->manages($user, $organisation)) {
                continue;
            }

            $subscription = $this->subscriptionRepository->findCurrentOf($organisation->getId());

            if (null === $this->refusalOf($subscription, $account)) {
                $found[] = $subscription;
            }
        }

        return $found;
    }

    public function priceOn(Subscription $subscription, BillingAccount $account): ?Price
    {
        if (Plan::Free === $subscription->getPlan() || null === $subscription->getBillingInterval()) {
            return null;
        }

        if (Plan::Solo === $subscription->getScheduledPlan()) {
            $offered = $this->catalogue->inForce();

            return $this->countryTable->planPrice($offered->plan(Plan::Solo), $account->getCountryCode(), $account->getCurrency(), $offered);
        }

        $paid = $subscription->getPurchasedPrice();

        if (null !== $paid && $paid['currency'] === $account->getCurrency()) {
            return new Price($paid['month'], $paid['year']);
        }

        return $this->catalogue->soldTo($subscription)->plan($subscription->getPlan())->price($account->getCurrency());
    }

    public function joinsAt(Subscription $subscription): ?DateTimeImmutable
    {
        return self::joinsNow($subscription) || self::open($subscription) ? null : $subscription->getPeriodEnd();
    }

    public static function isOpen(Subscription $subscription): bool
    {
        return self::open($subscription);
    }

    public function join(Subscription $here, Uuid $organisationId, User $user): ?BillingAccountMove
    {
        $account = $here->getBillingAccount();
        $joining = $this->subscriptionRepository->findOneBy(['organisation' => $organisationId]);

        if (null === $joining || !$this->manages($user, $joining->getOrganisation())) {
            throw new ApiException(ErrorCode::BillingManageRequired, 'billing.account.billing_manage_required');
        }

        $this->refuseUnpayable($here);

        // Locked before the provider is told, so of two accounts adding it at once the database picks one and the other is refused.
        return $this->entityManager->wrapInTransaction(function () use ($joining, $account, $here, $user): ?BillingAccountMove {
            $this->entityManager->refresh($joining, LockMode::PESSIMISTIC_WRITE);
            $refusal = $this->refusalOf($joining, $account);

            if (null !== $refusal) {
                throw new ApiException($refusal, ErrorCode::OnContract === $refusal ? 'billing.account.on_contract' : 'billing.account.already_on_account');
            }

            $now = $this->clock->now();

            if (self::joinsNow($joining)) {
                $this->carryOut($joining, $account, ChangedBy::member($user->getId()), $now);
                $this->record(self::JOIN_CHOSEN, self::JOIN_CHOSEN_HERE, $joining->getOrganisation(), $here->getOrganisation(), $user);
                $this->tell(MoveNotice::Joined, $joining, $account, null);

                return null;
            }

            $open = self::open($joining);
            $move = new BillingAccountMove($joining, BillingAccountMoveKind::Join, $account, $here->getOrganisation(), $user->getId(), $open ? null : $joining->getPeriodEnd(), $now);
            $this->entityManager->persist($move);
            $this->entityManager->flush();

            if (!$open) {
                $this->moveAtProvider($move);
            }

            $this->record(self::JOIN_CHOSEN, self::JOIN_CHOSEN_HERE, $joining->getOrganisation(), $here->getOrganisation(), $user);
            $this->tell($open ? MoveNotice::JoinsOnceSettled : MoveNotice::Joins, $joining, $account, $move);

            return $move;
        });
    }

    public function cancelJoin(Subscription $here, Uuid $organisationId, User $user): void
    {
        $account = $here->getBillingAccount();
        $move = $this->waiting($organisationId, BillingAccountMoveKind::Join, $account);

        if (null === $move) {
            throw new ApiException(ErrorCode::NothingWaiting, 'billing.account.nothing_waiting');
        }

        $joining = $move->getSubscription();

        if (!$this->mayPaySeparately($joining, $account, $user)) {
            throw new ApiException(ErrorCode::BillingManageRequired, 'billing.account.billing_manage_required');
        }

        if ($move->isProviderMoved()) {
            $this->provider(fn () => $this->paymentProvider->moveSubscription($joining, $joining->getBillingAccount(), $this->priceOn($joining, $joining->getBillingAccount())));
        }

        $this->entityManager->wrapInTransaction(function () use ($move, $joining, $here, $user, $account): void {
            $this->entityManager->remove($move);
            $this->record(self::JOIN_CANCELLED, self::JOIN_CANCELLED_HERE, $joining->getOrganisation(), $here->getOrganisation(), $user);
            $this->tell(MoveNotice::JoinCancelled, $joining, $account, null);
        });
    }

    /** An organisation on Free has no renewal to wait for, so it leaves at once and null is returned, as a Free join is carried out. */
    public function paySeparately(Subscription $here, Uuid $organisationId, User $user): ?BillingAccountMove
    {
        $account = $here->getBillingAccount();
        $leaving = $this->subscriptionRepository->findOneBy(['organisation' => $organisationId]);

        if (null === $leaving) {
            throw ApiException::notFound('access.not_found');
        }

        $onAccount = $leaving->getBillingAccount()->getId()->equals($account->getId());

        // A second press from a page drawn before a Free organisation left gets the answer the first one did.
        $alreadyLeft = !$onAccount && Plan::Free === $leaving->getPlan() && null !== $this->leftAt($leaving, $account);

        if (!$onAccount && !$alreadyLeft) {
            throw ApiException::notFound('access.not_found');
        }

        $side = $this->consentingSide($leaving, $here, $account, $user);

        if (null === $side) {
            throw new ApiException(ErrorCode::BillingManageRequired, 'billing.account.billing_manage_required');
        }

        if ($alreadyLeft) {
            return null;
        }

        $waiting = $this->moveRepository->findOf($leaving);

        if (null !== $waiting) {
            if ($waiting->isJoin() || !$waiting->getBillingAccount()->getId()->equals($account->getId())) {
                throw new ApiException(ErrorCode::AlreadyOnAccount, 'billing.account.already_on_account');
            }

            return $waiting;
        }

        if (!$this->othersStay($leaving)) {
            throw new ApiException(ErrorCode::OnlyOrganisation, 'billing.account.only_organisation');
        }

        $now = $this->clock->now();

        if (Plan::Free === $leaving->getPlan()) {
            $this->entityManager->wrapInTransaction(function () use ($leaving, $side, $user, $account, $now): void {
                $this->entityManager->refresh($leaving, LockMode::PESSIMISTIC_WRITE);

                // Held or just paid, a purchase is billed by the provider to the account it would leave (sc-220799).
                if (null !== $leaving->getUnconfirmedPurchase() || Plan::Free !== $leaving->getPlan()) {
                    throw new ApiException(ErrorCode::PlanChangeUnavailable, 'billing.plan_change_unavailable');
                }

                $this->carryOut($leaving, $this->ownAccountFor($leaving), ChangedBy::member($user->getId()), $now);
                $this->record(self::LEAVE_CHOSEN, self::LEAVE_CHOSEN_HERE, $leaving->getOrganisation(), $side, $user);
                $this->tell(MoveNotice::Left, $leaving, $account, null);
            });

            return null;
        }

        $move = new BillingAccountMove($leaving, BillingAccountMoveKind::Leave, $account, $side, $user->getId(), $leaving->getPeriodEnd() ?? $now, $now);

        // A downgrade it had already chosen stays its own, so Keep never undoes it.
        if ($this->contracts->isSelfServe($leaving) && null === $leaving->getScheduledPlan()) {
            $this->scheduledChanges->schedule($leaving, $user);
            $move->markProviderMoved();
        }

        $this->entityManager->wrapInTransaction(function () use ($move, $leaving, $side, $user, $account): void {
            $this->entityManager->persist($move);
            $this->record(self::LEAVE_CHOSEN, self::LEAVE_CHOSEN_HERE, $leaving->getOrganisation(), $side, $user);
            $this->tell(MoveNotice::Leaves, $leaving, $account, $move);
        });

        return $move;
    }

    public function keep(Subscription $here, Uuid $organisationId, User $user): void
    {
        $account = $here->getBillingAccount();
        $move = $this->waiting($organisationId, BillingAccountMoveKind::Leave, $account);

        if (null === $move) {
            $subscription = $this->subscriptionRepository->findOneBy(['organisation' => $organisationId]);

            if (null !== $subscription && $subscription->getBillingAccount()->getId()->equals($account->getId())) {
                throw new ApiException(ErrorCode::AlreadyStaying, 'billing.account.already_staying');
            }

            $since = null === $subscription ? null : $this->leftAt($subscription, $account);

            if (null === $since) {
                throw ApiException::notFound('access.not_found');
            }

            throw new ApiException(ErrorCode::PaidSeparately, 'billing.account.paid_separately', members: ['since' => $since->format(\DATE_ATOM)]);
        }

        if (!$this->mayKeep($move, $user)) {
            $chosenBy = self::chosenItself($move) ? 'itself' : 'another';

            throw new ApiException(ErrorCode::BillingManageRequired, 'billing.account.billing_manage_required', members: ['chosenBy' => $chosenBy]);
        }

        $leaving = $move->getSubscription();

        if ($move->isProviderMoved()) {
            $this->scheduledChanges->undo($leaving, $user);
        }

        $this->entityManager->wrapInTransaction(function () use ($move, $leaving, $here, $user, $account): void {
            $this->entityManager->remove($move);
            $this->record(self::LEAVE_WITHDRAWN, self::LEAVE_WITHDRAWN_HERE, $leaving->getOrganisation(), $here->getOrganisation(), $user);
            $this->tell(MoveNotice::Kept, $leaving, $account, $move);
        });
    }

    /** Run after ended months lapse, so a joining organisation's unused month never reaches the account it joins. */
    public function carryOutDue(): int
    {
        $now = $this->clock->now();
        $done = 0;

        foreach ($this->moveRepository->findToCarryOut($now) as $move) {
            $subscription = $move->getSubscription();

            if (null === $move->getDueAt()) {
                if (self::joinsNow($subscription) || !self::open($subscription)) {
                    $this->settled($move);
                }

                continue;
            }

            try {
                $this->entityManager->wrapInTransaction(function () use ($move, $subscription, $now): void {
                    $by = ChangedBy::system('app:billing:carry-out-moves:' . $move->getId()->toRfc4122(), 'The renewal it waited for came (sc-3944).');
                    $to = $move->isJoin() ? $move->getBillingAccount() : $this->ownAccountFor($subscription);
                    $this->carryOut($subscription, $to, $by, $now);
                    $this->entityManager->remove($move);
                    $this->record(
                        $move->isJoin() ? self::JOINED : self::LEFT,
                        $move->isJoin() ? self::JOINED_HERE : self::LEFT_HERE,
                        $subscription->getOrganisation(),
                        $move->getChosenFrom(),
                        null,
                    );
                });
                ++$done;
            } catch (Throwable $exception) {
                $this->logger->error('A billing account move could not be carried out; it is tried again next minute.', ['move' => $move->getId()->toRfc4122(), 'exception' => $exception]);
            }
        }

        return $done;
    }

    private function carryOut(Subscription $subscription, BillingAccount $to, ChangedBy $by, DateTimeImmutable $now): void
    {
        $from = $subscription->getBillingAccount();

        $this->subscriptionChanger->moveToAccount($subscription, $to, $by, function () use ($subscription, $from, $to, $now): void {
            $this->entityManager->flush();
            $this->carryOpenMonths($subscription->getOrganisation(), $from, $to);

            if ([] === $this->subscriptionRepository->findOn($from) && [] === $this->moveRepository->findJoining($from)) {
                $free = $this->freeCredits($from);

                if ($free > 0) {
                    $reference = 'closed/' . $from->getId()->toRfc4122();
                    $this->creditLedger->write($from->getId(), null, CreditLedgerKind::Moved, -$free, $reference . '/out', $now);
                    $this->creditLedger->write($to->getId(), null, CreditLedgerKind::Moved, $free, $reference . '/in', $now);
                }

                $from->close($now);
            }

            $this->entityManager->flush();
        });
        $this->entityManager->refresh($from);
        $this->entityManager->refresh($to);
    }

    private function carryOpenMonths(Organisation $organisation, BillingAccount $from, BillingAccount $to): void
    {
        $connection = $this->entityManager->getConnection();
        $grants = Type\vec(Type\shape(['id' => Type\string(), 'left' => Type\int()]))->coerce($connection->fetchAllAssociative(
            <<<'SQL'
                SELECT g.id, g.amount - g.used - (SELECT COALESCE(SUM(h.credits), 0) FROM included_credit_holds h WHERE h.included_credit_grant_id = g.id)::int AS left
                FROM included_credit_grants g
                WHERE g.organisation_id = :organisation AND g.billing_account_id = :from AND g.lapsed_at IS NULL
                ORDER BY g.period_start
                FOR UPDATE OF g
                SQL,
            ['organisation' => $organisation->getId()->toRfc4122(), 'from' => $from->getId()->toRfc4122()],
        ));

        foreach ($grants as $grant) {
            $moved = Math\maxva(0, Math\minva($grant['left'], $this->freeCredits($from)));

            if ($moved > 0) {
                // A month can move out, back and out again, so each move is its own pair of lines and never meets an earlier one's reference.
                $reference = 'month/' . $grant['id'] . '/' . Uuid::v7()->toRfc4122();
                $this->creditLedger->write($from->getId(), $organisation->getId(), CreditLedgerKind::Moved, -$moved, $reference . '/out');
                $this->creditLedger->write($to->getId(), $organisation->getId(), CreditLedgerKind::Moved, $moved, $reference . '/in');
            }

            $connection->executeStatement('UPDATE included_credit_grants SET billing_account_id = :to WHERE id = :id', ['to' => $to->getId()->toRfc4122(), 'id' => $grant['id']]);
        }
    }

    private function freeCredits(BillingAccount $account): int
    {
        $held = Type\shape(['credit_balance' => Type\int(), 'credits_held' => Type\int()])->coerce($this->entityManager->getConnection()->fetchAssociative(
            'SELECT credit_balance, credits_held FROM billing_accounts WHERE id = :id FOR UPDATE',
            ['id' => $account->getId()->toRfc4122()],
        ));

        return Math\maxva(0, $held['credit_balance'] - $held['credits_held']);
    }

    private function settled(BillingAccountMove $move): void
    {
        try {
            $this->moveAtProvider($move);
        } catch (Throwable $exception) {
            $this->logger->error('A settled join could not be told to the provider; it is tried again next minute.', ['move' => $move->getId()->toRfc4122(), 'exception' => $exception]);

            return;
        }

        $move->fallsDueAt($move->getSubscription()->getPeriodEnd() ?? $this->clock->now());
        $this->entityManager->flush();
    }

    /** Billed to the joining account from now, nothing charged for the change, so its renewal is the first charge there. */
    private function moveAtProvider(BillingAccountMove $move): void
    {
        $subscription = $move->getSubscription();

        if (null === $subscription->getExternalRef()) {
            return;
        }

        $this->provider(fn () => $this->paymentProvider->moveSubscription($subscription, $move->getBillingAccount(), $this->priceOn($subscription, $move->getBillingAccount())));
        $move->markProviderMoved();
    }

    private function provider(callable $call): void
    {
        try {
            $call();
        } catch (Throwable $exception) {
            throw new ApiException(ErrorCode::ServiceUnavailable, previous: $exception);
        }
    }

    private function ownAccountFor(Subscription $subscription): BillingAccount
    {
        $organisation = $subscription->getOrganisation();
        $country = $organisation->getCountryCode();
        $contact = $this->ownerAddresses->of($organisation)[0][1] ?? $subscription->getBillingAccount()->getContactEmail();
        $account = new BillingAccount($contact, $this->countryTable->of($country)->currency, $country);
        $this->entityManager->persist($account);

        return $account;
    }

    private function refuseUnpayable(Subscription $here): void
    {
        $account = $here->getBillingAccount();

        if ($this->contracts->covers($here)) {
            throw new ApiException(ErrorCode::OnContract, 'billing.account.on_contract');
        }

        if (null === $account->getPaymentMethodType()) {
            throw new ApiException(ErrorCode::NoPaymentMethod, 'billing.account.no_payment_method');
        }

        if (Iter\any($this->paidFor($account), self::open(...))) {
            throw new ApiException(ErrorCode::OpenPayment, 'billing.account.open_payment');
        }
    }

    private function refusalOf(Subscription $joining, BillingAccount $account): ?ErrorCode
    {
        return match (true) {
            $joining->getBillingAccount()->getId()->equals($account->getId()), null !== $this->moveRepository->findOf($joining) => ErrorCode::AlreadyOnAccount,
            Iter\count($this->paidFor($joining->getBillingAccount())) > 1 && !$this->othersStay($joining) => ErrorCode::AlreadyOnAccount,
            $this->contracts->covers($joining) => ErrorCode::OnContract,
            default => null,
        };
    }

    private function waiting(Uuid $organisationId, BillingAccountMoveKind $kind, BillingAccount $account): ?BillingAccountMove
    {
        $subscription = $this->subscriptionRepository->findOneBy(['organisation' => $organisationId]);
        $move = null === $subscription ? null : $this->moveRepository->findOf($subscription);

        return null !== $move && $kind === $move->getKind() && $move->getBillingAccount()->getId()->equals($account->getId()) ? $move : null;
    }

    /** When it last left this account, and null when its last move was not off this account. */
    private function leftAt(Subscription $subscription, BillingAccount $account): ?DateTimeImmutable
    {
        $last = $this->entityManager->getConnection()->fetchAssociative(
            "SELECT from_value, occurred_at FROM subscription_changes WHERE subscription_id = :subscription AND kind = 'billing_account' ORDER BY occurred_at DESC, id DESC LIMIT 1",
            ['subscription' => $subscription->getId()->toRfc4122()],
        );

        if (false === $last || $last['from_value'] !== $account->getId()->toRfc4122()) {
            return null;
        }

        return new DateTimeImmutable(Type\string()->coerce($last['occurred_at']));
    }

    /** The side whose billing.manage lets Pay separately through: the page's organisation first, then the leaving one, then any other on the account. */
    private function consentingSide(Subscription $leaving, Subscription $here, BillingAccount $account, User $user): ?Organisation
    {
        if ($this->manages($user, $here->getOrganisation())) {
            return $here->getOrganisation();
        }

        if ($this->manages($user, $leaving->getOrganisation())) {
            return $leaving->getOrganisation();
        }

        return Iter\search(
            $this->paidFor($account),
            fn (Subscription $other): bool => !$other->getId()->equals($leaving->getId()) && $this->manages($user, $other->getOrganisation()),
        )?->getOrganisation();
    }

    private function manages(User $user, Organisation $organisation): bool
    {
        return $this->membershipDirectory->grantsIn($user, $organisation->getId())?->holds(Permission::BillingManage) ?? false;
    }

    private function record(string $action, string $actionHere, Organisation $moving, Organisation $chosenFrom, ?User $user): void
    {
        $actor = null === $user ? Actor::System : Actor::User;
        $this->auditor->record($action, PlanChanger::SUBJECT, $moving->getId(), $actor, $user?->getId());

        if (!$chosenFrom->getId()->equals($moving->getId())) {
            $this->auditor->record($actionHere, PlanChanger::SUBJECT, $chosenFrom->getId(), $actor, $user?->getId());
        }
    }

    private function tell(MoveNotice $notice, Subscription $moving, BillingAccount $account, ?BillingAccountMove $move): void
    {
        $organisations = Vec\unique_by(
            [$moving->getOrganisation(), ...Vec\map($this->paidFor($account), static fn (Subscription $other): Organisation => $other->getOrganisation())],
            static fn (Organisation $organisation): string => $organisation->getId()->toRfc4122(),
        );
        $price = MoveNotice::Joins === $notice && $moving->getBillingAccount()->getCurrency() !== $account->getCurrency() ? $this->priceOn($moving, $account) : null;

        $this->mailer->send(
            $notice,
            $moving->getOrganisation(),
            $move?->getDueAt(),
            null === $price ? null : [
                'amount' => BillingInterval::Year === $moving->getBillingInterval() ? $price->yearly : $price->monthly,
                'currency' => $account->getCurrency(),
                'yearly' => BillingInterval::Year === $moving->getBillingInterval(),
            ],
            $organisations,
        );
    }

    private static function chosenItself(BillingAccountMove $move): bool
    {
        return $move->getChosenFrom()->getId()->equals($move->getSubscription()->getOrganisation()->getId());
    }

    private static function joinsNow(Subscription $subscription): bool
    {
        return null === $subscription->getUnconfirmedPurchase() && (Plan::Free === $subscription->getPlan() || null === $subscription->getPeriodEnd());
    }

    private static function open(Subscription $subscription): bool
    {
        return null !== $subscription->getUnconfirmedPurchase() || SubscriptionStatus::PastDue === $subscription->getStatus() || SubscriptionStatus::ReadOnly === $subscription->getStatus();
    }
}
