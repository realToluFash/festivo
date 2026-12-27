<?php

declare(strict_types=1);

namespace App\Domain\Organisation;

use App\Domain\Billing\SubscriptionStarter;
use App\Domain\Organisation\EmailDomains\ManagedAccounts;
use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\Terms\TermsAcceptanceRecorder;
use App\Domain\User\Mail\AccountLanguage;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Str;
use Psl\Vec;

/** The step sc-57's details screen calls: a new organisation, its seeded roles, its founder as Owner and billing contact, its Free subscription (sc-3927), and the founder's acceptance of the Terms in force for it (sc-150522), without which it founds nothing (sc-158263). */
final readonly class OrganisationFounder
{
    public function __construct(
        private ManagedAccounts $managedAccounts,
        private OrganisationRules $organisationRules,
        private MembershipMachine $membershipMachine,
        private AccountLanguage $accountLanguage,
        private EntityManagerInterface $entityManager,
        private SubscriptionStarter $subscriptionStarter,
        private TermsAcceptanceRecorder $termsAcceptanceRecorder,
    ) {
    }

    /**
     * Currency follows the country, the timezone is the device's, the contact address is the owner's.
     *
     * @param ?string $termsAccepted the effective date of the Terms the screen showed over the button pressed
     * @param ?string $acceptedAs    the name the same screen is saving, not yet on the account: a refusal here may flush
     */
    public function found(User $owner, string $name, string $countryCode, string $timezone, ?string $termsAccepted = null, ?string $acceptedAs = null): Organisation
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
        $termsInForce = $this->termsAcceptanceRecorder->accepted($termsAccepted);

        $organisation = new Organisation(
            $fields['name'],
            $fields['countryCode'],
            $fields['currency'],
            $fields['timezone'],
            $fields['contactAddress'],
            $fields['locale'],
            $owner->takeRegistrationSource(),
        );
        $this->entityManager->persist($organisation);

        if (null !== $termsInForce) {
            $this->termsAcceptanceRecorder->record($organisation, $owner, $acceptedAs ?? $owner->getName(), $termsInForce);
        }

        $roles = Vec\map(SeededRole::cases(), static fn (SeededRole $seeded): Role => new Role($organisation, $seeded));

        foreach ($roles as $role) {
            $this->entityManager->persist($role);
        }

        $this->subscriptionStarter->startFree($organisation, $contact);
        $this->membershipMachine->join($organisation, $owner, $roles[0], MembershipStatus::Active, MembershipChannel::SelfCreated, $owner);

        return $organisation;
    }
}
