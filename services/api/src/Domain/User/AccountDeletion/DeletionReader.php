<?php

declare(strict_types=1);

namespace App\Domain\User\AccountDeletion;

use App\Domain\Organisation\Handover\WorkHandover;
use App\Domain\Organisation\SignInRules\SignInRules;
use App\Domain\User\TwoFactor\SecondFactors;
use App\Entity\AccountDeletion;
use App\Entity\Membership;
use App\Entity\ProviderIdentity;
use App\Entity\TermsAcceptance;
use App\Entity\User;
use App\Enum\AppleRevocation;
use App\Enum\IdentityProvider;
use App\Enum\MembershipStatus;
use App\Repository\MembershipRepository;
use App\Repository\ProviderIdentityRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Vec;

/** What deleting this account asks for and leaves, and the receipt once it is accepted. */
final readonly class DeletionReader
{
    public function __construct(
        private SecondFactors $secondFactors,
        private SignInRules $signInRules,
        private ProviderIdentityRepository $providerIdentityRepository,
        private MembershipRepository $membershipRepository,
        private WorkHandover $workHandover,
        private SoleOwnerships $soleOwnerships,
        private AppleConfirmation $appleConfirmation,
        private DeletionContact $deletionContact,
        private EntityManagerInterface $entityManager,
    ) {
    }

    /** @return array<string, mixed> */
    public function describe(User $user): array
    {
        $providers = Vec\map($this->providerIdentityRepository->findBy(['user' => $user], ['provider' => 'ASC']), static fn (ProviderIdentity $identity): string => $identity->getProvider()->value);
        $email = $user->getPrimaryEmailAddress();
        $memberships = $this->membershipRepository->findAllFor($user);
        $contact = $this->deletionContact->of($user);
        $singleSignOn = null === $email ? null : $this->signInRules->singleSignOnRefusal($email->getAddress(), $user);

        return [
            'ways' => [
                // One with a password confirms with it alone, as every other change to how they sign in asks (sc-206806).
                'password' => null !== $user->getPassword(),
                'providers' => $providers,
                'sso' => null === $singleSignOn ? null : $singleSignOn->members,
                'phone' => null === $user->getPassword() && [] === $providers && null === $singleSignOn && true === $user->getPrimaryPhoneNumber()?->isVerified()
                    ? ContactMask::phone($user->getPrimaryPhoneNumber()?->getNumber() ?? '')
                    : null,
                'email' => $email?->getAddress(),
            ],
            'twoFactor' => $this->secondFactors->isOn($user) ? $this->secondFactors->askable($user) : null,
            'contact' => $contact['masked'] ?? null,
            'canTell' => $this->deletionContact->canTell($contact),
            'apple' => match (true) {
                !Iter\contains($providers, IdentityProvider::Apple->value) => 'not_linked',
                null !== $this->appleConfirmation->held($user) => 'confirmed',
                default => 'needed',
            },
            'member' => Iter\any($memberships, static fn (Membership $membership): bool => MembershipStatus::LeftOrRemoved !== $membership->getStatus()),
            'leads' => Iter\any($memberships, fn (Membership $membership): bool => $membership->isActive() && [] !== $this->workHandover->heldBy($membership) && [] !== $this->workHandover->otherOwners($membership)),
            'terms' => $this->acceptedTerms($user),
            'organisations' => $this->soleOwnerships->described($user),
        ];
    }

    /** @return array{by: string, contact: ?string, canTell: bool, apple: string, terms: bool} the same however often it is asked for */
    public function receipt(AccountDeletion $deletion): array
    {
        $user = $deletion->getUser();
        $contact = $this->deletionContact->of($user);

        return [
            'by' => ClosingAccounts::goneBy($user, $deletion->getAcceptedAt())->format('Y-m-d'),
            'contact' => $contact['masked'] ?? null,
            'canTell' => $this->deletionContact->canTell($contact),
            'apple' => match ($deletion->getApple()) {
                AppleRevocation::NotLinked => 'not_linked',
                AppleRevocation::ByHand => 'by_hand',
                AppleRevocation::Waiting, AppleRevocation::Revoked => 'by_soirely',
            },
            'terms' => $this->acceptedTerms($user),
        ];
    }

    private function acceptedTerms(User $user): bool
    {
        return null !== $this->entityManager->getRepository(TermsAcceptance::class)->findOneBy(['accountId' => $user->getId()]);
    }
}
