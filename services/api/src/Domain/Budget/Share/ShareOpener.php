<?php

declare(strict_types=1);

namespace App\Domain\Budget\Share;

use App\Domain\Budget\Http\SharedBudgetSerialiser;
use App\Domain\User\Attempts\GuardedAttempt;
use App\Domain\User\Attempts\WrongSecret;
use App\Entity\BudgetShareLink;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Http\LinkTokens;
use App\Repository\BudgetShareLinkRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;
use SensitiveParameter;
use Symfony\Component\PasswordHasher\Hasher\PasswordHasherFactoryInterface;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;

/**
 * Opening a share link, signed out (sc-94). Revoked, ended, a removed payer's and never made are one answer, 404, so a holder learns nothing from which (the contract's rule against telling "not yours" from "not there"). Only a link that opens is counted.
 */
final readonly class ShareOpener
{
    public function __construct(
        private BudgetShareLinkRepository $budgetShareLinkRepository,
        private ShareLinkRules $shareLinkRules,
        private SharedBudgetSerialiser $sharedBudgetSerialiser,
        private GuardedAttempt $guardedAttempt,
        private PasswordHasherFactoryInterface $passwordHasherFactory,
        private RateLimiterFactoryInterface $budgetSharePassphraseLimiter,
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
    ) {
    }

    /** @return array<string, mixed> */
    public function open(#[SensitiveParameter] string $token, #[SensitiveParameter] ?string $passphrase): array
    {
        $link = '' === $token ? null : $this->budgetShareLinkRepository->findOneByTokenHash(LinkTokens::hash($token));

        if (null === $link || !$this->shareLinkRules->opensNow($link)) {
            throw ApiException::notFound('access.not_found');
        }

        $hash = $link->getPassphraseHash();

        if (null === $hash) {
            return $this->shown($link);
        }

        if (null === $passphrase) {
            return self::gate($link, false);
        }

        if ('' === $passphrase) {
            return self::gate($link, true);
        }

        $wrong = new ApiException(ErrorCode::InvalidCredentials, 'access.not_found');

        try {
            return $this->guardedAttempt->attempt(
                fn () => $this->entityManager->refresh($link, LockMode::PESSIMISTIC_WRITE),
                fn (): array => [$this->budgetSharePassphraseLimiter->create($link->getId()->toRfc4122())],
                function () use ($link, $hash, $passphrase, $wrong): array|WrongSecret {
                    if (!$this->shareLinkRules->opensNow($link)) {
                        throw ApiException::notFound('access.not_found');
                    }

                    if (!$this->passwordHasherFactory->getPasswordHasher(User::class)->verify($hash, $passphrase)) {
                        return new WrongSecret($wrong);
                    }

                    return $this->shown($link);
                },
                'limits.tries',
            );
        } catch (ApiException $refusal) {
            // A wrong passphrase is the gate again, not an error: the budget is charged and the person may try again.
            if ($refusal === $wrong) {
                return self::gate($link, true);
            }

            throw $refusal;
        }
    }

    /** @return array<string, mixed> */
    private function shown(BudgetShareLink $link): array
    {
        $this->entityManager->getConnection()->executeStatement(
            'UPDATE budget_share_links SET opens = opens + 1, last_opened_at = :now WHERE id = :id',
            ['now' => $this->clock->now(), 'id' => $link->getId()->toRfc4122()],
            ['now' => Types::DATETIME_IMMUTABLE],
        );

        return ['kind' => 'share', 'share' => $this->sharedBudgetSerialiser->shared($link)];
    }

    /** @return array{kind: string, eventName: string, wrong: bool} */
    private static function gate(BudgetShareLink $link, bool $wrong): array
    {
        return ['kind' => 'passphrase', 'eventName' => $link->getEvent()->getName(), 'wrong' => $wrong];
    }
}
