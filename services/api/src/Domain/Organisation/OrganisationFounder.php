<?php

declare(strict_types=1);

namespace App\Domain\Organisation;

use App\Domain\Billing\SubscriptionStarter;
use App\Domain\Organisation\EmailDomains\ManagedAccounts;
use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\Terms\TermsInForce;
use App\Domain\User\Mail\AccountLanguage;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use DateTimeZone;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** The step sc-57's details screen calls: a new organisation, its seeded roles, its founder as Owner and billing contact, its Free subscription (sc-3927), and the founder's acceptance of the Terms in force for it (sc-150522). */
final readonly class OrganisationFounder
{
    public function __construct(
        private ManagedAccounts $managedAccounts,
        private OrganisationRules $organisationRules,
        private MembershipMachine $membershipMachine,
        private AccountLanguage $accountLanguage,
        private EntityManagerInterface $entityManager,
        private SubscriptionStarter $subscriptionStarter,
        private TermsInForce $termsInForce,
        private ClockInterface $clock,
    ) {
    }

    /**
     * Currency follows the country, the timezone is the device's, the contact address is the owner's.
     *
     * @param ?string $termsAccepted the effective date of the Terms the screen showed over the button pressed
     */
    public function found(User $owner, string $name, string $countryCode, string $timezone, ?string $termsAccepted = null): Organisation
    {
        $this->managedAccounts->refuseUnlessHome($owner, null, 'create');

        $contact = $owner->getPrimaryEmailAddress()?->getAddress()
            ?? throw new LogicException('An account with no primary address cannot found an organisation.');

        $country = Str\uppercase(Str\trim($countryCode));

        $fields = $this->organisationRules->check([
            'name' => $name,
            'countryCode' => $country,
            'currency' => Regions::isCountry($country) ? Regions::currencyOf($country) : '',
            'timezone' => $timezone,
            'contactAddress' => $contact,
            'locale' => $this->accountLanguage->of($owner),
        ]);

        $organisation = new Organisation(
            $fields['name'],
            $fields['countryCode'],
            $fields['currency'],
            $fields['timezone'],
            $fields['contactAddress'],
            $fields['locale'],
        );
        $this->acceptTerms($organisation, $owner, $termsAccepted);
        $this->entityManager->persist($organisation);
        $roles = Vec\map(SeededRole::cases(), static fn (SeededRole $seeded): Role => new Role($organisation, $seeded));

        foreach ($roles as $role) {
            $this->entityManager->persist($role);
        }

        $this->subscriptionStarter->startFree($organisation, $contact);
        $this->membershipMachine->join($organisation, $owner, $roles[0], MembershipStatus::Active, MembershipChannel::SelfCreated, $owner);

        return $organisation;
    }

    /** Founding is the acceptance of the Terms the screen showed, while they are still those in force; a screen that showed none, or older ones, records nothing. */
    private function acceptTerms(Organisation $organisation, User $owner, ?string $termsAccepted): void
    {
        $effectiveOn = $this->termsInForce->effectiveOn;

        if (null !== $effectiveOn && $termsAccepted === $effectiveOn->format('Y-m-d')) {
            $organisation->acceptTerms($owner, $this->clock->now()->setTimezone(new DateTimeZone('UTC')), $effectiveOn);
        }
    }
}
