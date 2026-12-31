<?php

declare(strict_types=1);

namespace App\Domain\Guest;

use App\Audit\Auditor;
use App\Domain\Billing\Interfaces\BillingReadOnlyInterface;
use App\Domain\Billing\Interfaces\HardLimitsInterface;
use App\Domain\Guest\Group\GuestGroupEditor;
use App\Domain\Guest\Link\InvitationLinks;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Guest\Model\NewGuest;
use App\Domain\Guest\Nigeria\CountOnLargeAdd;
use App\Domain\Guest\Nigeria\PeopleInNigeria;
use App\Entity\AuditEntry;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestGroup;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\GuestSource;
use App\Http\Exception\ApiException;
use App\Http\IdempotencyKey;
use App\Locale\NameNormaliser;
use App\Repository\GuestRepository;
use DateInterval;
use DateTimeImmutable;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** Locks the event so two adds of one name queue (sc-1468). The audit holds who and when only: no name outlives the purge. */
final readonly class GuestAdder
{
    public const string ADDED = 'guest.added';

    private const int KEPT_HOURS = 24;

    public function __construct(
        private GuestRepository $guestRepository,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private GuestListPublisher $guestListPublisher,
        private GuestNeedsRecord $guestNeedsRecord,
        private GuestGroupEditor $guestGroupEditor,
        private HardLimitsInterface $hardLimits,
        private BillingReadOnlyInterface $billingReadOnly,
        private CountOnLargeAdd $countOnLargeAdd,
        private ClockInterface $clock,
    ) {
    }

    /** Refused 409 `guest_already_listed`, with `guest` the one to open when only one person's name matches, unless `allowDuplicate`; 403 past the plan's people per event or the ceiling (sc-3930). */
    public function add(Event $event, NewGuest $new, User $by, bool $allowDuplicate, bool $checkContactMatches = false, ?IdempotencyKey $key = null): Guest
    {
        [$guest, $created] = $this->entityManager->wrapInTransaction(function () use ($event, $new, $by, $allowDuplicate, $checkContactMatches, $key): array {
            $this->entityManager->refresh($event, LockMode::PESSIMISTIC_WRITE);
            if (null !== $key) {
                $prior = $this->guestRepository->findOneBy(['event' => $event, 'addedBy' => $by, 'addKey' => $key->key]);
                if (null !== $prior) {
                    if ($prior->getCreatedAt() < $this->keptSince()) {
                        $prior->clearAdd();
                        $this->entityManager->flush();
                    } else {
                        if ($prior->isErased() || $prior->isRemoved()) {
                            throw ApiException::notFound('access.not_found');
                        }
                        if (!$prior->matchesAdd($key->fingerprint)) {
                            throw new ApiException(ErrorCode::IdempotencyKeyReused, 'guest.idempotency_key_reused');
                        }

                        return [$prior, false];
                    }
                }
            }
            $this->billingReadOnly->requireNewWorkOn($event);
            $group = $checkContactMatches ? $this->groupOf($event, $new, $by) : null;

            if (!$allowDuplicate) {
                $this->refuseMatches($event, $new, $checkContactMatches);
            }

            $this->hardLimits->requirePeopleRoom($event, 1 + Iter\count($new->companions));
            $guest = $this->list($event, $new, $checkContactMatches ? $group : $this->groupOf($event, $new, $by), $by, GuestSource::Typed);
            if (null !== $key) {
                $guest->recordAdd($key->key, $key->fingerprint);
            }
            $this->entityManager->flush();

            return [$guest, true];
        });

        if ($created) {
            $this->guestListPublisher->publish($event);
        }

        return $guest;
    }

    public function pruneAddKeys(): int
    {
        return (int) $this->entityManager->getConnection()->executeStatement(
            'UPDATE guests SET add_key = NULL, add_fingerprint = NULL WHERE add_key IS NOT NULL AND created_at < :since',
            ['since' => $this->keptSince()->format('Y-m-d H:i:s')],
        );
    }

    public function countPrunableAddKeys(): int
    {
        return (int) $this->entityManager->getConnection()->fetchOne(
            'SELECT COUNT(*) FROM guests WHERE add_key IS NOT NULL AND created_at < :since',
            ['since' => $this->keptSince()->format('Y-m-d H:i:s')],
        );
    }

    private function keptSince(): DateTimeImmutable
    {
        return $this->clock->now()->sub(new DateInterval(Str\format('PT%dH', self::KEPT_HOURS)));
    }

    private function refuseMatches(Event $event, NewGuest $new, bool $checkContactMatches): void
    {
        $named = $this->guestRepository->findNamed($event, $new->nameKey, 2);
        $name = [] !== $named;

        if ($checkContactMatches && (null !== $new->email || null !== $new->mobile)) {
            $listed = $this->guestRepository->findContactsOnList($event);
            $email = null !== $new->email && isset($listed['emails'][Str\lowercase($new->email)]);
            $mobile = null !== $new->mobile && isset($listed['mobiles'][$new->mobile]);

            if ($email || $mobile) {
                throw new ApiException(ErrorCode::GuestAlreadyListed, 'guest.contact_already_listed', members: [
                    'matchedFields' => [...($name ? ['fullName'] : []), ...($email ? ['email'] : []), ...($mobile ? ['mobile'] : [])],
                ]);
            }
        }

        if ($name) {
            throw new ApiException(
                ErrorCode::GuestAlreadyListed,
                'guest.already_listed',
                // Without the contact check, an email or a mobile may match too, and a contact match names nobody (sc-202199).
                members: $checkContactMatches && 1 === Iter\count($named) ? ['guest' => ['id' => ($named[0]->getHost() ?? $named[0])->getId()->toRfc4122()]] : [],
                parameters: ['{name}' => $new->fullName],
            );
        }
    }

    /**
     * Every one or none, checked against the plan as a whole in the transaction that makes them (sc-7579). A name already listed is added, as the review list warned.
     *
     * @param non-empty-list<NewGuest> $news
     *
     * @return list<Guest>
     */
    public function addAll(Event $event, array $news, User $by, GuestSource $source): array
    {
        $guests = $this->entityManager->wrapInTransaction(function () use ($event, $news, $by, $source): array {
            $this->entityManager->refresh($event, LockMode::PESSIMISTIC_WRITE);
            $this->billingReadOnly->requireNewWorkOn($event);
            $this->hardLimits->requirePeopleRoom($event, Math\sum(Vec\map($news, static fn (NewGuest $new): int => 1 + Iter\count($new->companions))));
            $guests = Vec\map($news, fn (NewGuest $new): Guest => $this->list($event, $new, $this->groupOf($event, $new, $by), $by, $source));
            $this->entityManager->flush();

            return $guests;
        });

        $this->guestListPublisher->publish($event);
        $this->countOnLargeAdd->added(Iter\count(Vec\filter($news, static fn (NewGuest $new): bool => PeopleInNigeria::isNigerian($new->mobile))));

        return $guests;
    }

    /** The one audit entry for a guest arriving, added here or copied with a duplicated event (sc-3656). */
    public static function recordAdded(Auditor $auditor, Guest $guest, User $by, ?GuestSource $source = null): AuditEntry
    {
        return $auditor->record(self::ADDED, 'Guest', $guest->getId(), Actor::User, $by->getId(), $by->getName(), null === $source ? [] : ['source' => [null, $source->value]]);
    }

    /** One guest and their companions, in a group the caller has settled, inside the caller's transaction, which holds the event's lock and has checked the plan (sc-3781); the caller publishes the list. */
    public function listWithin(Event $event, NewGuest $new, ?GuestGroup $group, User $by, GuestSource $source): Guest
    {
        return $this->list($event, $new, $group, $by, $source);
    }

    private function groupOf(Event $event, NewGuest $new, User $by): ?GuestGroup
    {
        return null === $new->group ? null : $this->guestGroupEditor->settle($event, $new->group, $by);
    }

    /** Someone new has no needs to read or replace, so none are written unless they have some. */
    private function list(Event $event, NewGuest $new, ?GuestGroup $group, User $by, GuestSource $source): Guest
    {
        $guest = Guest::listed($event, $new->fullName, $new->nameKey, $new->email, $new->mobile, $by, InvitationLinks::token(), InvitationLinks::token());
        $guest->setLanguage($new->language);
        $guest->setGreetAs($new->greetAs);
        $guest->inviteAsHousehold(true === $new->household && [] !== $new->companions);
        $guest->setGroup($group);
        $this->entityManager->persist($guest);
        self::recordAdded($this->auditor, $guest, $by, $source);
        $this->writeNeeds($guest, $new->needs, $by);

        foreach ($new->companions as $index => $name) {
            $companion = Guest::companionOf($guest, $name, null === $name ? null : NameNormaliser::key($name), $index + 1, $by);
            $this->entityManager->persist($companion);
            self::recordAdded($this->auditor, $companion, $by, $source);
            $this->writeNeeds($companion, $new->companionNeeds[$index] ?? null, $by);
        }

        return $guest;
    }

    private function writeNeeds(Guest $person, ?GuestNeeds $needs, User $by): void
    {
        if (null !== $needs && !$needs->equals(GuestNeeds::none())) {
            $this->guestNeedsRecord->write($person, $needs, $by);
        }
    }
}
