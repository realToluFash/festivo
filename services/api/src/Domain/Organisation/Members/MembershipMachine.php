<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Members;

use App\Audit\Auditor;
use App\Domain\Enquiry\Consultation\ConsultationEditor;
use App\Domain\Enquiry\EnquiryEditor;
use App\Domain\Organisation\DomainJoining\JoinOfferFinder;
use App\Domain\Organisation\DomainJoining\RemovalClock;
use App\Domain\Organisation\EmailDomains\ManagedAccounts;
use App\Entity\Membership;
use App\Entity\MembershipTransition;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Enum\Suspension;
use App\Http\Exception\ApiException;
use App\Repository\EnquiryRepository;
use App\Repository\EventPersonRepository;
use App\Repository\MembershipRepository;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psr\Clock\ClockInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Every way into an organisation, and every move inside one, recorded as a transition (sc-67). Flushing is the caller's. */
final readonly class MembershipMachine
{
    public function __construct(
        private MembershipRepository $membershipRepository,
        private EntityManagerInterface $entityManager,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
        private RemovalClock $removalClock,
        private EventPersonRepository $eventPersonRepository,
        private Auditor $auditor,
        private ManagedAccounts $managedAccounts,
        private EnquiryRepository $enquiryRepository,
        private EnquiryEditor $enquiryEditor,
        private ConsultationEditor $consultationEditor,
    ) {
    }

    /** A new row, or the account's old one when it left or was removed: one per account and organisation. */
    public function join(Organisation $organisation, User $user, Role $role, MembershipStatus $entry, MembershipChannel $channel, ?User $actor): Membership
    {
        // Every way in goes through here, so none is left open to a managed account (sc-563); each path also refuses first, outside its transaction, so the refusal's record stays.
        $this->managedAccounts->refuseUnlessHome($user, $organisation, $channel->value);

        $existing = $this->membershipRepository->findOneBy(['organisation' => $organisation, 'user' => $user]);

        if (null === $existing) {
            $now = $this->clock->now();
            $membership = new Membership($organisation, $user, $role, $entry, $now);
            $membership->setDomain(self::domainFor($user, $channel));
            $this->entityManager->persist($membership);
            $this->record($membership, null, $entry, $channel, $actor, $now);
            $this->removalClock->wind($membership);

            return $membership;
        }

        $returning = MembershipStatus::LeftOrRemoved === $existing->getStatus();
        $approved = MembershipStatus::PendingApproval === $existing->getStatus() && MembershipStatus::Active === $entry;

        if (!$returning && !$approved) {
            throw new ApiException(ErrorCode::AlreadyAMember, $this->translator->trans('members.already_a_member'));
        }

        $existing->setDomain(self::domainFor($user, $channel));
        $existing->changeRole($role);
        $this->move($existing, $entry, $channel, $actor);

        return $existing;
    }

    /** A request to join, through any channel, waits for somebody who manages members (sc-392), as Member until they choose a role. */
    public function ask(Organisation $organisation, User $user, MembershipChannel $channel): Membership
    {
        $member = $this->entityManager->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => SeededRole::Member])
            ?? throw new ApiException(ErrorCode::InternalError, 'The organisation is missing a seeded role.');

        return $this->join($organisation, $user, $member, MembershipStatus::PendingApproval, $channel, $user);
    }

    /** `$at` is the instant it happened, when that is not now: a request removed at its deadline (sc-392). A move to suspended says why. */
    public function move(Membership $membership, MembershipStatus $to, MembershipChannel $channel, ?User $actor, ?DateTimeImmutable $at = null, ?Suspension $why = null): void
    {
        $now = $at ?? $this->clock->now();
        $from = $membership->getStatus();
        $membership->setStatus($to, $now);

        if (MembershipStatus::Suspended === $to) {
            $membership->setSuspension($why ?? throw new LogicException('A suspension says why.'), $now);
        } else {
            $membership->setSuspension(null, null);
            $membership->setRemovesAt(null);
        }

        // A suspension keeps the roles on events, for a restore to bring back; leaving or removal ends them (sc-29912).
        if (MembershipStatus::LeftOrRemoved === $to) {
            foreach ($this->eventPersonRepository->findToEnd($membership) as $person) {
                $this->auditor->record('event_person.removed', 'EventPerson', $person->getId(), null === $actor ? Actor::System : Actor::User, $actor?->getId(), $actor?->getName(), [
                    'eventId' => [null, $person->getEvent()->getId()->toRfc4122()],
                    'membershipId' => [null, $membership->getId()->toRfc4122()],
                    'role' => [$person->getRole()->value, null],
                    'membershipStatus' => [$from->value, $to->value],
                ]);
                $this->entityManager->remove($person);
            }

            // Their enquiries are assigned to nobody, and show Not assigned to an Owner or an Admin (sc-31226).
            foreach ($this->enquiryRepository->findAssignedTo($membership) as $enquiry) {
                $this->enquiryEditor->unassign($enquiry, $membership, null === $actor ? Actor::System : Actor::User, $actor?->getId(), $actor?->getName());
            }

            // The consultations they led are led by nobody, and remind nobody until someone is given them (sc-31228).
            $this->consultationEditor->unlead($membership, null === $actor ? Actor::System : Actor::User, $actor?->getId(), $actor?->getName());
        }

        $this->record($membership, $from, $to, $channel, $actor, $now);
        $this->removalClock->wind($membership);
    }

    /** Only company domain joining ties a membership to the address it came through (sc-564), so whichever channel brings the row in last decides. */
    private static function domainFor(User $user, MembershipChannel $channel): ?string
    {
        return MembershipChannel::Domain === $channel ? JoinOfferFinder::domainFor($user) : null;
    }

    private function record(Membership $membership, ?MembershipStatus $from, MembershipStatus $to, MembershipChannel $channel, ?User $actor, DateTimeImmutable $at): void
    {
        $this->entityManager->persist(new MembershipTransition($membership, $from, $to, $channel, $actor, $at));
    }
}
