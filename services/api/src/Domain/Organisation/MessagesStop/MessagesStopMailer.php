<?php

declare(strict_types=1);

namespace App\Domain\Organisation\MessagesStop;

use App\Domain\User\Mail\UserMailer;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Enum\AccountMail;
use App\Repository\MembershipRepository;
use DateTimeImmutable;

/** Each owner hears that the organisation's messages stopped or go again, in their own language and zone, and never why: support tells them that in writing (Terms 7.4). */
final readonly class MessagesStopMailer
{
    public function __construct(
        private UserMailer $userMailer,
        private MembershipRepository $membershipRepository,
    ) {
    }

    public function sendStopped(Organisation $organisation, DateTimeImmutable $at): void
    {
        $this->send(AccountMail::MessagesStopped, 'messagesStopped', $organisation, $at);
    }

    public function sendResumed(Organisation $organisation, DateTimeImmutable $at): void
    {
        $this->send(AccountMail::MessagesResumed, 'messagesResumed', $organisation, $at);
    }

    private function send(AccountMail $mail, string $prefix, Organisation $organisation, DateTimeImmutable $at): void
    {
        foreach ($this->membershipRepository->findOwnersIn($organisation) as $owner) {
            $address = self::address($owner);

            if (null === $address) {
                continue;
            }

            $user = $owner->getUser();
            $locale = $this->userMailer->localeFor($user);
            $named = ['{organisation}' => $organisation->getName()];

            $this->userMailer->send($mail, $address, $locale, $prefix . '.subject', [
                $this->userMailer->line($prefix . '.body', $locale, [...$named, '{when}' => $this->userMailer->moment($at, $user, $locale)]),
                '--',
                $this->userMailer->line($prefix . '.footer', $locale, $named),
            ], $named);
        }
    }

    private static function address(Membership $owner): ?string
    {
        return $owner->isActive() ? $owner->getUser()->getPrimaryEmailAddress()?->getAddress() : null;
    }
}
