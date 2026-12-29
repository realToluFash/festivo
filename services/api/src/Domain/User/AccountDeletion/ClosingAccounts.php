<?php

declare(strict_types=1);

namespace App\Domain\User\AccountDeletion;

use App\Entity\AccountDeletion;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use DateInterval;
use DateTimeImmutable;
use DateTimeZone;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Contracts\Translation\LocaleAwareInterface;

/** An account whose deletion was accepted signs in no more; whoever proves it is theirs is told the day it is gone by. */
final readonly class ClosingAccounts
{
    public function __construct(
        #[Autowire(service: 'translator')]
        private LocaleAwareInterface $translator,
    ) {
    }

    /** The day in the person's own zone, fixed when it was accepted. */
    public static function goneBy(User $user, DateTimeImmutable $acceptedAt): DateTimeImmutable
    {
        return self::inTheirZone($user, $acceptedAt)->add(new DateInterval(AccountDeletion::PROMISED_WITHIN));
    }

    public static function inTheirZone(User $user, DateTimeImmutable $at): DateTimeImmutable
    {
        return $at->setTimezone(new DateTimeZone($user->getTimezone() ?? 'UTC'));
    }

    /** Only after every factor has passed: before that the sign-in is refused as any other is. */
    public function refuse(User $user): void
    {
        $acceptedAt = $user->getDeletionAcceptedAt();

        if (null === $acceptedAt) {
            return;
        }

        $by = self::goneBy($user, $acceptedAt);

        throw new ApiException(
            ErrorCode::AccountBeingDeleted,
            'account.being_deleted',
            members: ['by' => $by->format('Y-m-d')],
            parameters: ['{date}' => DeletionDay::written($by, $this->translator->getLocale())],
        );
    }
}
