<?php

declare(strict_types=1);

namespace App\Domain\Staff;

use App\Domain\User\EmailAddressNormaliser;
use App\Domain\User\VerifiedContacts;
use App\Entity\EmailAddress;
use App\Entity\Event;
use App\Entity\PhoneNumber;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Locale\FormerMember;
use App\Repository\EmailAddressRepository;
use App\Repository\PhoneNumberRepository;
use App\Repository\StaffMemberRepository;
use Closure;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;

/** The name each person goes by at an event (sc-4015): their roster entry's, the first by id when they are on it twice, else their account's. An entry is theirs by its member, the account a code signed in, or as VerifiedContactOwner has it, resolved for the whole roster in one query per kind of contact. */
final readonly class RosterNames
{
    public function __construct(
        private StaffMemberRepository $staffMemberRepository,
        private PhoneNumberRepository $phoneNumberRepository,
        private EmailAddressRepository $emailAddressRepository,
        private FormerMember $formerMember,
    ) {
    }

    /** @return Closure(?User): string nobody is somebody whose account was deleted */
    public function of(Event $event): Closure
    {
        $roster = $this->staffMemberRepository->findOnEvent($event);
        $owners = $this->owners($roster);
        $names = [];

        foreach ($roster as $entry) {
            foreach ([$entry->getMember(), $entry->getAccount(), $owners[$entry->getId()->toRfc4122()] ?? null] as $user) {
                if (null !== $user) {
                    $names[$user->getId()->toRfc4122()] ??= $entry->getFullName();
                }
            }
        }

        return fn (?User $user): string => null === $user ? $this->formerMember->name() : $names[$user->getId()->toRfc4122()] ?? $user->getName();
    }

    /** @return Closure(StaffMember): bool whether an entry of the event's roster is the user's, as ServiceTables::isTheirs has it */
    public function isTheirs(Event $event, User $user): Closure
    {
        $owners = $this->owners($this->staffMemberRepository->findOnEvent($event));

        return static fn (StaffMember $entry): bool => self::isOne($entry, $user, $owners);
    }

    /** @return list<StaffMember> every entry that is the user's, on any event */
    public function entriesOf(User $user): array
    {
        $entries = $this->staffMemberRepository->findPossiblyOf($user, VerifiedContacts::emailsOf($user), VerifiedContacts::numbersOf($user));
        $owners = $this->owners($entries);

        return Vec\filter($entries, static fn (StaffMember $entry): bool => self::isOne($entry, $user, $owners));
    }

    /** @return Closure(StaffMember): ?User the account an entry of the event's roster is, as ServiceTables::isTheirs has it */
    public function accountOf(Event $event): Closure
    {
        $owners = $this->owners($this->staffMemberRepository->findOnEvent($event));

        return static fn (StaffMember $entry): ?User => $entry->getMember() ?? $entry->getAccount() ?? $owners[$entry->getId()->toRfc4122()] ?? null;
    }

    /** @param array<string, User> $owners */
    private static function isOne(StaffMember $entry, User $user, array $owners): bool
    {
        return Iter\any(
            [$entry->getMember(), $entry->getAccount(), $owners[$entry->getId()->toRfc4122()] ?? null],
            static fn (?User $one): bool => true === $one?->getId()->equals($user->getId()),
        );
    }

    /**
     * @param list<StaffMember> $roster
     *
     * @return array<string, User> each entry's verified contact's owner, by the entry's id
     */
    private function owners(array $roster): array
    {
        $mobiles = Vec\filter(Vec\map($roster, static fn (StaffMember $entry): string => $entry->getMobile() ?? ''), static fn (string $one): bool => '' !== $one);
        $emails = Vec\filter(Vec\map($roster, static fn (StaffMember $entry): string => $entry->getEmail() ?? ''), static fn (string $one): bool => '' !== $one);
        $byPhone = Dict\from_entries(Vec\map($this->phoneNumberRepository->findVerifiedAmong($mobiles), static fn (PhoneNumber $one): array => [$one->getNumber(), $one->getUser()]));
        $byEmail = Dict\from_entries(Vec\map($this->emailAddressRepository->findVerifiedAmong($emails), static fn (EmailAddress $one): array => [$one->getAddress(), $one->getUser()]));
        $owners = [];

        foreach ($roster as $entry) {
            $owner = $byPhone[$entry->getMobile() ?? ''] ?? $byEmail[EmailAddressNormaliser::normalise($entry->getEmail() ?? '')] ?? null;

            if (null !== $owner) {
                $owners[$entry->getId()->toRfc4122()] = $owner;
            }
        }

        return $owners;
    }
}
