<?php

declare(strict_types=1);

namespace App\Domain\Guest;

use App\Audit\Auditor;
use App\Deletion\DeletionRecorder;
use App\Domain\Billing\Interfaces\HardLimitsInterface;
use App\Domain\Guest\Group\GuestGroupEditor;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Guest\Model\NewGuest;
use App\Entity\Guest;
use App\Entity\GuestGroup;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\RecordedDeletionKind;
use App\Http\EntityTag;
use App\Http\Exception\ApiException;
use App\Locale\NameNormaliser;
use App\Repository\GuestRepository;
use App\Repository\KitchenCopyRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** The audit names the fields changed and holds none of their values: no name or contact may outlive the purge (sc-1468). */
final readonly class GuestEditor
{
    public const string UPDATED = 'guest.updated';

    public function __construct(
        private GuestRepository $guestRepository,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private GuestListPublisher $guestListPublisher,
        private GuestNeedsRecord $guestNeedsRecord,
        private GuestRules $guestRules,
        private GuestGroupEditor $guestGroupEditor,
        private HardLimitsInterface $hardLimits,
        private DeletionRecorder $deletionRecorder,
        private KitchenCopyRepository $kitchenCopyRepository,
        private ClockInterface $clock,
    ) {
    }

    /**
     * @param list<?string>     $companionIds       beside `$new->companions`: the companion each place keeps, null for one added; one left out is removed
     * @param list<string>|null $erasedCompanionIds the erased places Edit showed before this draft
     */
    public function edit(Guest $guest, ?string $ifMatch, NewGuest $new, array $companionIds, User $by, bool $allowDuplicate, ?array $erasedCompanionIds = null): Guest
    {
        if (null === $ifMatch || '*' === Str\trim($ifMatch)) {
            throw new ApiException(ErrorCode::PreconditionRequired, 'guest.version_required');
        }

        $event = $guest->getEvent();
        $changed = $this->entityManager->wrapInTransaction(function () use ($guest, $event, $ifMatch, $new, $companionIds, $by, $allowDuplicate, $erasedCompanionIds): bool {
            $this->entityManager->refresh($event, LockMode::PESSIMISTIC_WRITE);
            $this->entityManager->refresh($guest, LockMode::PESSIMISTIC_WRITE);

            if (!EntityTag::matches($ifMatch, EntityTag::of($guest->getVersion()))) {
                throw new ApiException(ErrorCode::PreconditionFailed, 'guest.changed_since');
            }

            $companions = $this->guestRepository->findCompanionsOf($guest);
            $kept = $this->kept($companions, $companionIds);
            foreach ($companions as $companion) {
                $id = $companion->getId()->toRfc4122();
                if (null !== $erasedCompanionIds && $companion->isErased() && !Iter\contains_key($kept, $id) && !Iter\contains($erasedCompanionIds, $id)) {
                    throw new ApiException(ErrorCode::GuestErased, 'their_data.guest_erased');
                }
            }
            self::keepsTheArrived($guest, $companions, $kept);
            $household = (null === $new->household ? $guest->isInvitedAsHousehold() : $new->household) && [] !== $new->companions;
            $this->keepsTheHousehold($guest, $kept, $new, $companionIds, $household);
            $group = null === $new->group ? $guest->getGroup() : $this->guestGroupEditor->settle($event, $new->group, $by);
            $fields = self::changed($guest, $companions, $new, $companionIds, $group, $household);
            $needsBefore = $this->guestNeedsRecord->of([$guest, ...$companions]);
            $needsChanged = self::needsChanged($needsBefore, $guest, $new, $companionIds);

            if ([] === $fields && !$needsChanged) {
                return false;
            }

            $renamed = $new->nameKey !== $guest->getNameKey();

            if ($renamed && !$allowDuplicate && null !== $this->guestRepository->findOneNamed($event, $new->nameKey, $guest)) {
                throw new ApiException(ErrorCode::GuestAlreadyListed, 'guest.already_listed', parameters: ['{name}' => $new->fullName]);
            }

            $given = Iter\count(Vec\filter_keys($new->companions, static fn (int $index): bool => null === ($companionIds[$index] ?? null)));
            $this->hardLimits->requirePeopleRoom($event, $given - (Iter\count($companions) - Iter\count($kept)));

            $guest->setFullName($new->fullName, $new->nameKey);
            $guest->setEmail($new->email);
            $guest->setMobile($new->mobile, $this->clock->now());
            $guest->setLanguage($new->language);
            $guest->setGreetAs($new->greetAs);
            $guest->setGroup($group);
            $guest->inviteAsHousehold($household);
            $guest->raiseVersion();

            $removed = Vec\filter($companions, static fn (Guest $companion): bool => !Iter\contains_key($kept, $companion->getId()->toRfc4122()));

            foreach ($removed as $companion) {
                $this->entityManager->remove($companion);
            }

            if ([] !== $removed) {
                $this->deletionRecorder->deleted(RecordedDeletionKind::Companion, Vec\map($removed, static fn (Guest $companion): Uuid => $companion->getId()), $this->clock->now(), $by->getId());
                $this->kitchenCopyRepository->forget($event, Vec\map($removed, static fn (Guest $companion): string => $companion->getId()->toRfc4122()));
            }

            if (null !== $new->needs) {
                $this->guestNeedsRecord->write($guest, $new->needs, $by);
            }

            foreach ($new->companions as $index => $name) {
                $id = $companionIds[$index] ?? null;
                $nameKey = null === $name ? null : NameNormaliser::key($name);
                $needs = $new->companionNeeds[$index] ?? null;

                if (null === $id) {
                    $companion = Guest::companionOf($guest, $name, $nameKey, $index + 1, $by);
                    $this->entityManager->persist($companion);
                    $this->guestNeedsRecord->write($companion, $needs ?? GuestNeeds::none(), $by);
                    continue;
                }

                $companion = $kept[$id];
                $companion->setFullName($name, $nameKey);
                $companion->setPosition($index + 1);

                if (null !== $needs) {
                    $this->guestNeedsRecord->write($companion, $needs, $by);
                }
            }

            if ([] !== $fields) {
                $this->auditor->record(
                    self::UPDATED,
                    'Guest',
                    $guest->getId(),
                    Actor::User,
                    $by->getId(),
                    $by->getName(),
                    Dict\from_keys($fields, static fn (string $_): array => [null, null]),
                );
            }

            $this->entityManager->flush();

            return true;
        });

        if ($changed) {
            $this->guestListPublisher->publish($event);
        }

        return $guest;
    }

    /**
     * Refused 409 `guest_arrived`, as a removal is (sc-1454): taking an arrived companion off would erase their arrival.
     *
     * @param list<Guest>          $companions
     * @param array<string, Guest> $kept
     */
    private static function keepsTheArrived(Guest $guest, array $companions, array $kept): void
    {
        $dropped = Vec\filter($companions, static fn (Guest $companion): bool => $companion->hasArrived() && !Iter\contains_key($kept, $companion->getId()->toRfc4122()));

        if ([] === $dropped) {
            return;
        }

        $stayed = [['id' => $guest->getId()->toRfc4122(), 'fullName' => $guest->getFullName(), 'why' => 'companionArrived']];

        throw new ApiException(ErrorCode::GuestArrived, 'guest.companion_arrived', parameters: ['{name}' => $guest->getFullName() ?? ''], members: ['stayed' => $stayed, 'why' => 'companionArrived']);
    }

    /**
     * Refused 422 on the control that would do it (sc-5223): while the household is Coming without its named guest, it stays a household with somebody on Coming, so the reply is changed first. A place added counts as Coming, as it would be.
     *
     * @param array<string, Guest> $kept
     * @param list<?string>        $ids
     */
    private function keepsTheHousehold(Guest $guest, array $kept, NewGuest $new, array $ids, bool $household): void
    {
        if (!$guest->isComingWithoutHolder()) {
            return;
        }

        $coming = Iter\count(Vec\filter(
            Vec\keys($new->companions),
            static fn (int $index): bool => null === ($ids[$index] ?? null) || !$kept[$ids[$index]]->isNotComingByGuest(),
        ));

        if ($household && $coming > 0) {
            return;
        }

        $path = $household || [] === $new->companions ? 'companions' : 'invitedAsHousehold';

        throw ApiException::validation([$this->guestRules->violation($path, 'validation.guest_household_without_holder', ['{name}' => $guest->getFullName() ?? ''])]);
    }

    /**
     * @param list<Guest>   $companions
     * @param list<?string> $ids
     *
     * @return array<string, Guest>
     */
    private function kept(array $companions, array $ids): array
    {
        $theirs = Dict\from_entries(Vec\map($companions, static fn (Guest $companion): array => [$companion->getId()->toRfc4122(), $companion]));
        $kept = [];
        $violations = [];

        foreach ($ids as $index => $id) {
            if (null === $id) {
                continue;
            }

            if (!Iter\contains_key($theirs, $id) || Iter\contains_key($kept, $id)) {
                $violations[] = $this->guestRules->violation("companions[{$index}].id", 'validation.guest_companion_unknown');
                continue;
            }

            $kept[$id] = $theirs[$id];
        }

        if ([] !== $violations) {
            throw ApiException::validation($violations);
        }

        return $kept;
    }

    /**
     * @param array<string, GuestNeeds> $before by the person's id
     * @param list<?string>             $ids
     */
    private static function needsChanged(array $before, Guest $guest, NewGuest $new, array $ids): bool
    {
        $differs = static fn (?string $id, ?GuestNeeds $needs): bool => null === $id
            ? null !== $needs && !$needs->equals(GuestNeeds::none())
            : null !== $needs && !($before[$id] ?? GuestNeeds::none())->equals($needs);

        return $differs($guest->getId()->toRfc4122(), $new->needs)
            || Iter\any(Vec\keys($new->companions), static fn (int $index): bool => $differs($ids[$index] ?? null, $new->companionNeeds[$index] ?? null));
    }

    /**
     * @param list<Guest>   $companions
     * @param list<?string> $ids
     *
     * @return list<string>
     */
    private static function changed(Guest $guest, array $companions, NewGuest $new, array $ids, ?GuestGroup $group, bool $household): array
    {
        $before = Vec\map($companions, static fn (Guest $companion): array => [$companion->getId()->toRfc4122(), $companion->getFullName()]);
        $after = Vec\map(Vec\keys($new->companions), static fn (int $index): array => [$ids[$index] ?? null, $new->companions[$index]]);

        return Vec\keys(Dict\filter([
            'fullName' => $guest->getFullName() !== $new->fullName,
            'email' => $guest->getEmail() !== $new->email,
            'mobile' => $guest->getMobile() !== $new->mobile,
            'language' => $guest->getLanguage() !== $new->language,
            'greetAs' => $guest->getGreetAs() !== $new->greetAs,
            'companions' => $before !== $after,
            'group' => $guest->getGroup() !== $group,
            'invitedAsHousehold' => $guest->isInvitedAsHousehold() !== $household,
        ]));
    }
}
