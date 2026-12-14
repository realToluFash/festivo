<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits;

use App\Audit\Auditor;
use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Credits\Mail\CreditApprovalMailer;
use App\Domain\Billing\Credits\Model\CreditBackLine;
use App\Entity\BillingAccount;
use App\Entity\CreditCorrection;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\CreditCorrectionKind;
use App\Enum\CreditCorrectionStatus;
use App\Enum\ErrorCode;
use App\Enum\UsageKind;
use App\Http\Exception\ApiException;
use App\Locale\LocaleNumbers;
use App\Repository\SubscriptionRepository;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** Support's grants and credit backs (sc-147455). Every step holds the account's row lock, so two corrections of one line never both see it in full. */
final readonly class CreditCorrections
{
    public const array ACTIONS = [
        'grant' => [
            'applied' => 'organisation.credits_granted',
            'asked' => 'organisation.credits_grant_asked',
            'approved' => 'organisation.credits_grant_approved',
            'declined' => 'organisation.credits_grant_declined',
            'withdrawn' => 'organisation.credits_grant_withdrawn',
        ],
        'credit_back' => [
            'applied' => 'organisation.credits_credited_back',
            'asked' => 'organisation.credits_credit_back_asked',
            'approved' => 'organisation.credits_credit_back_approved',
            'declined' => 'organisation.credits_credit_back_declined',
            'withdrawn' => 'organisation.credits_credit_back_withdrawn',
        ],
    ];

    /** At most nine digits, so it fits the ledger's INT. */
    private const int MOST = 999_999_999;

    public function __construct(
        private EntityManagerInterface $entityManager,
        private CreditLedger $creditLedger,
        private CreditBackLines $creditBackLines,
        private HeldForCredits $heldForCredits,
        private Catalogue $catalogue,
        private Auditor $auditor,
        private CreditApprovalMailer $creditApprovalMailer,
        private SubscriptionRepository $subscriptionRepository,
        private ClockInterface $clock,
    ) {
    }

    public function grant(Organisation $organisation, BillingAccount $account, User $staff, string $credits, string $reason, string $locale): CreditCorrection
    {
        return $this->ask($organisation, $account, $staff, CreditCorrectionKind::Grant, null, $credits, $reason, $locale);
    }

    public function creditBack(Organisation $organisation, BillingAccount $account, User $staff, string $line, string $credits, string $reason, string $locale): CreditCorrection
    {
        $named = CreditBackLines::named($line) ?? throw ApiException::notFound('access.not_found');

        return $this->ask($organisation, $account, $staff, CreditCorrectionKind::CreditBack, $named, $credits, $reason, $locale);
    }

    public function approve(Organisation $organisation, BillingAccount $account, User $staff, string $correctionId): CreditCorrection
    {
        return $this->entityManager->wrapInTransaction(function () use ($organisation, $account, $staff, $correctionId): CreditCorrection {
            $balance = $this->lockBalance($account);
            $correction = $this->awaiting($account, $correctionId);

            if ($correction->isAskedBy($staff)) {
                throw ApiException::forbidden('credits.own_request');
            }

            if (CreditCorrectionKind::CreditBack === $correction->getKind()) {
                $line = $this->lineOf($account, $correction);
                $left = $line?->left() ?? 0;

                if ($correction->getCredits() > $left) {
                    throw new ApiException(ErrorCode::Conflict, 'credits.only_left', members: ['left' => $left], parameters: ['left' => $left]);
                }
            }

            $now = $this->now();
            $correction->applied($staff, $now);
            $this->entityManager->flush();
            $this->creditLedger->write($account->getId(), $correction->getOrganisationId(), $correction->getKind()->ledgerKind(), $correction->getCredits(), $correction->reference(), $now);
            $this->audit($this->madeFrom($account, $correction, $organisation), $correction, 'approved', $staff, $balance, $balance + $correction->getCredits(), [
                'reason' => [null, $correction->getReason()],
                'decidedBy' => [null, $staff->getName()],
            ]);
            $this->entityManager->flush();
            $this->heldForCredits->release($account->getId());

            return $correction;
        });
    }

    public function decline(Organisation $organisation, BillingAccount $account, User $staff, string $correctionId, string $reason): CreditCorrection
    {
        $because = Str\trim($reason);

        if ('' === $because) {
            throw ApiException::validation([self::violation('reason', 'validation.credit_reason_blank')]);
        }

        return $this->entityManager->wrapInTransaction(function () use ($organisation, $account, $staff, $correctionId, $because): CreditCorrection {
            $balance = $this->lockBalance($account);
            $correction = $this->awaiting($account, $correctionId);

            if ($correction->isAskedBy($staff)) {
                throw ApiException::forbidden('credits.own_request');
            }

            $correction->declined($staff, $because, $this->now());
            $this->audit($this->madeFrom($account, $correction, $organisation), $correction, 'declined', $staff, $balance, $balance, [
                'reason' => [null, $correction->getReason()],
                'declinedBecause' => [null, $because],
                'decidedBy' => [null, $staff->getName()],
            ]);
            $this->entityManager->flush();

            return $correction;
        });
    }

    public function withdraw(Organisation $organisation, BillingAccount $account, User $staff, string $correctionId): CreditCorrection
    {
        return $this->entityManager->wrapInTransaction(function () use ($organisation, $account, $staff, $correctionId): CreditCorrection {
            $balance = $this->lockBalance($account);
            $correction = $this->awaiting($account, $correctionId);

            if (!$correction->isAskedBy($staff)) {
                throw ApiException::forbidden('credits.not_yours');
            }

            $correction->withdrawn($this->now());
            $this->audit($this->madeFrom($account, $correction, $organisation), $correction, 'withdrawn', $staff, $balance, $balance, ['reason' => [null, $correction->getReason()]]);
            $this->entityManager->flush();

            return $correction;
        });
    }

    /** Over the stretch it was made on, whatever its organisation's time zone is now. */
    public function lineOf(BillingAccount $account, CreditCorrection $correction): ?CreditBackLine
    {
        $channel = $correction->getChannel();
        $date = $correction->getLineDate();
        $from = $correction->getCoversFrom();
        $until = $correction->getCoversUntil();

        if (null === $channel || null === $date || null === $from || null === $until) {
            return null;
        }

        return $this->creditBackLines->within($account->getId(), $channel, $date, $from, $until);
    }

    /** The organisation the correction was asked from, or the page's own once that one has left the account. */
    private function madeFrom(BillingAccount $account, CreditCorrection $correction, Organisation $fallback): Organisation
    {
        $id = $correction->getOrganisationId();
        $paying = null === $id ? null : $this->subscriptionRepository->findOneBy(['organisation' => $id, 'billingAccount' => $account]);

        return $paying?->getOrganisation() ?? $fallback;
    }

    /** @param ?array{0: UsageKind, 1: DateTimeImmutable} $named */
    private function ask(Organisation $organisation, BillingAccount $account, User $staff, CreditCorrectionKind $kind, ?array $named, string $credits, string $reason, string $locale): CreditCorrection
    {
        $typed = Str\trim($credits);
        $reason = Str\trim($reason);
        $whole = LocaleNumbers::whole($typed, $locale);
        $amount = null !== $whole && $whole <= self::MOST ? $whole : null;

        $correction = $this->entityManager->wrapInTransaction(function () use ($organisation, $account, $staff, $kind, $named, $typed, $amount, $reason): array {
            $balance = $this->lockBalance($account);
            $line = null === $named ? null : $this->creditBackLines->line($account->getId(), $named[0], $named[1], $organisation->getTimezone());

            if (null !== $named && null === $line) {
                throw ApiException::notFound('access.not_found');
            }

            $violations = [];

            if ('' === $typed) {
                $violations[] = self::violation('credits', 'validation.credit_amount_blank');
            } elseif (null === $amount || $amount < 1) {
                $violations[] = self::violation('credits', 'validation.credit_amount_whole');
            } elseif (null !== $line && 0 === $line->left()) {
                $violations[] = self::violation('credits', 'validation.credit_amount_none_left');
            } elseif (null !== $line && $amount > $line->left()) {
                $violations[] = self::violation('credits', 'validation.credit_amount_left', $line->left());
            }

            if ('' === $reason) {
                $violations[] = self::violation('reason', 'validation.credit_reason_blank');
            }

            if ([] !== $violations || null === $amount) {
                throw ApiException::validation($violations);
            }

            $now = $this->now();
            $correction = new CreditCorrection($account, $organisation->getId(), $kind, $amount, $line?->channel, $line?->date, $line?->units, $line?->from, $line?->until, $reason, $staff, $staff->getName(), $now);
            $this->entityManager->persist($correction);
            $waits = $this->catalogue->unitCosts()->waitsForApproval($amount);

            if ($waits) {
                $this->audit($organisation, $correction, 'asked', $staff, $balance, $balance, ['reason' => [null, $reason]]);
                $this->entityManager->flush();
                $this->creditApprovalMailer->send($correction, $organisation, $staff);

                return [$correction, true];
            }

            $correction->applied(null, $now);
            $this->entityManager->flush();
            $this->creditLedger->write($account->getId(), $organisation->getId(), $kind->ledgerKind(), $amount, $correction->reference(), $now);
            $this->audit($organisation, $correction, 'applied', $staff, $balance, $balance + $amount, ['reason' => [null, $reason]]);
            $this->entityManager->flush();

            return [$correction, false];
        });

        [$saved, $waits] = $correction;

        if (!$waits) {
            $this->heldForCredits->release($account->getId());
        }

        return $saved;
    }

    private function lockBalance(BillingAccount $account): int
    {
        return Type\int()->coerce($this->entityManager->getConnection()->fetchOne('SELECT credit_balance FROM billing_accounts WHERE id = :id FOR UPDATE', ['id' => $account->getId()->toRfc4122()]));
    }

    private function awaiting(BillingAccount $account, string $correctionId): CreditCorrection
    {
        $correction = Uuid::isValid($correctionId) ? $this->entityManager->find(CreditCorrection::class, $correctionId) : null;

        if (null === $correction || !$correction->getBillingAccount()->getId()->equals($account->getId())) {
            throw ApiException::notFound('access.not_found');
        }

        $this->entityManager->refresh($correction);

        if (CreditCorrectionStatus::Awaiting !== $correction->getStatus()) {
            throw ApiException::conflict('credits.decided');
        }

        return $correction;
    }

    /** @param array<string, array{0: mixed, 1: mixed}> $changes */
    private function audit(Organisation $organisation, CreditCorrection $correction, string $happened, User $staff, int $before, int $after, array $changes): void
    {
        $channel = $correction->getChannel();
        $date = $correction->getLineDate();

        $this->auditor->record(Type\string()->coerce(self::ACTIONS[$correction->getKind()->value][$happened]), 'Organisation', $organisation->getId(), Actor::Agent, $staff->getId(), $staff->getName(), [
            'credits' => [null, $correction->getCredits()],
            // Never below 0 on any screen (owner, 5 Dec, sc-3932 #127562).
            'balance' => [Math\maxva(0, $before), Math\maxva(0, $after)],
            ...$changes,
            'askedBy' => [null, $correction->getAskedByName()],
            ...(null === $channel || null === $date ? [] : ['creditLine' => [null, CreditBackLines::keyOf($channel, $date)]]),
        ]);
    }

    private function now(): DateTimeImmutable
    {
        $now = $this->clock->now()->setTimezone(new DateTimeZone('UTC'));

        return $now->setTime((int) $now->format('G'), (int) $now->format('i'), (int) $now->format('s'));
    }

    /** @return array{propertyPath: string, message: string, code: string, parameters: array<string, int|string>} */
    private static function violation(string $path, string $key, ?int $left = null): array
    {
        return ['propertyPath' => $path, 'message' => $key, 'code' => ErrorCode::ValidationFailed->value, 'parameters' => null === $left ? [] : ['left' => $left]];
    }
}
