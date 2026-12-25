<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Menu\Interfaces\ServingStationsInterface;
use App\Domain\Menu\Pick\MealAllergens;
use App\Domain\Service\Model\ServingTable;
use App\Domain\Staff\RosterNames;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\MenuCourse;
use App\Entity\ServiceAsk;
use App\Entity\ServiceItem;
use App\Entity\ServicePlate;
use App\Entity\ServiceReplacement;
use App\Entity\User;
use App\Enum\AskEnd;
use App\Enum\ErrorCode;
use App\Enum\ItemState;
use App\Enum\PlateStage;
use App\Http\Exception\ApiException;
use App\Repository\ServiceAskRepository;
use App\Repository\ServiceItemRepository;
use App\Repository\ServicePlateRepository;
use App\Repository\ServiceReplacementRepository;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/**
 * @phpstan-import-type RunOutRecord from ServiceItem
 *
 * @phpstan-type Item array{key: string, name: ?string}
 * @phpstan-type Refused array{why: 'allergen', flag: string}|array{why: 'notStated'}
 */
final readonly class RunOuts
{
    public const array STEPS = ['runOut', 'available', 'replace', 'ask', 'answer'];

    public function __construct(
        private EntityManagerInterface $entityManager,
        private ServiceItemRepository $serviceItemRepository,
        private ServicePlateRepository $servicePlateRepository,
        private ServiceReplacementRepository $serviceReplacementRepository,
        private ServiceAskRepository $serviceAskRepository,
        private ServingStationsInterface $servingStations,
        private ServingTables $servingTables,
        private GuestNeedsRecord $guestNeedsRecord,
        private ItemContains $itemContains,
        private RosterNames $rosterNames,
        private ServiceUndo $serviceUndo,
        private TranslatorInterface $translator,
    ) {
    }

    /** @param list<ServicePlate> $plates
     *  @return array<string, list<ServicePlate>> by guest id, the plates of the item's course on which each waits for a choice on it */
    public static function waitingOn(ServiceItem $item, array $plates): array
    {
        $states = [$item->getItemKey() => $item->getState()];
        $courseId = $item->getCourse()->getId()->toRfc4122();

        return Dict\group_by(
            Vec\filter($plates, static fn (ServicePlate $plate): bool => $plate->getCourse()->getId()->toRfc4122() === $courseId && [] !== ServiceRules::runOut($plate, $states)),
            static fn (ServicePlate $plate): string => $plate->getGuest()->getId()->toRfc4122(),
        );
    }

    public function alreadyOut(ServiceItem $item): ApiException
    {
        $record = $item->runOut();
        $by = null === ($record['by'] ?? null) ? null : $this->entityManager->find(User::class, Uuid::fromString($record['by']));
        $person = TrayRead::person($by, $this->rosterNames->of($item->getEvent()));

        return new ApiException(ErrorCode::ItemRunOut, null === $person ? 'service.item_run_out_unnamed' : 'service.item_run_out', members: [
            'item' => $item->getItemKey(),
            'runOut' => null === $record ? null : ['at' => $record['at'], 'by' => $person],
        ], parameters: null === $person ? [] : ['{name}' => $person['name']]);
    }

    public static function notRunOut(): ApiException
    {
        return new ApiException(ErrorCode::ItemNotRunOut, 'service.item_not_run_out');
    }

    public function markRunOut(MenuCourse $course, string $itemKey, DateTimeImmutable $now, User $by): void
    {
        $item = $this->serviceItemRepository->findOneOf($course, $itemKey);
        $servedAs = Vec\filter($this->serviceItemRepository->findOfCourse($course), static fn (ServiceItem $one): bool => $itemKey === ($one->getStanding()['with'] ?? null));
        $before = null === $item && [] === $servedAs ? ServiceUndo::nothing() : ServiceUndo::before(items: [...(null === $item ? [] : [$item]), ...$servedAs]);
        $made = ServiceUndo::none();

        foreach ($servedAs as $one) {
            $one->endStanding();
        }

        if (null === $item) {
            $item = new ServiceItem($course, $itemKey);
            $this->entityManager->persist($item);
            $made['items'][] = $item->getId()->toRfc4122();
        }

        $item->markRunOut($now, $by);
        $this->serviceUndo->recorded($course->getEvent(), 'runOut', $before, $made, $by, $now);
    }

    public function markAvailable(MenuCourse $course, string $itemKey, DateTimeImmutable $now, User $by): void
    {
        $item = $this->serviceItemRepository->findOneOf($course, $itemKey);

        if (null === $item || ItemState::RunOut !== $item->getState()) {
            throw self::notRunOut();
        }

        $before = ServiceUndo::before(items: [$item]);
        $item->markAvailable($now, $by);

        foreach ($this->serviceAskRepository->findOpenOf($item) as $ask) {
            $ask->end(AskEnd::Available, $now);
        }

        $this->serviceUndo->recorded($course->getEvent(), 'available', $before, ServiceUndo::none(), $by, $now);
    }

    /** @return int the guests it changed: with no guest, every guest waiting with no flag whose plate it changes */
    public function replace(MenuCourse $course, string $itemKey, ?string $withKey, ?string $guestId, DateTimeImmutable $now, User $by): int
    {
        $item = $this->serviceItemRepository->findOneOf($course, $itemKey);

        if (null === $item || ItemState::RunOut !== $item->getState()) {
            throw self::notRunOut();
        }

        $with = $this->with($course, $itemKey, $withKey);
        $waiting = self::waitingOn($item, $this->servicePlateRepository->findOfCourse($course));
        $asks = $this->asksOf($item);
        $open = self::open($asks);

        if (null === $guestId) {
            $changed = 0;
            $needs = $this->needsOf($waiting);

            foreach ($waiting as $id => $plates) {
                if (!isset($open[$id]) && !ServiceRules::isFlagged($needs[$id] ?? GuestNeeds::none()) && self::covers($itemKey, $withKey, $plates)) {
                    $this->apply($item, $plates, $with, $asks[$id] ?? null, true, false, $now, $by);
                    ++$changed;
                }
            }

            $item->stand($withKey, false, $now, $by);

            return $changed;
        }

        $plates = $waiting[$guestId] ?? null;

        if (null === $plates) {
            $this->chooseAgain($item, $guestId, $with, $asks[$guestId] ?? null, false, $now, $by);

            return 1;
        }

        $guest = $plates[0]->getGuest();
        $this->requireFor($course, $guest, $itemKey, $withKey, $plates);
        $this->apply($item, $plates, $with, $asks[$guestId] ?? null, false, false, $now, $by);

        return 1;
    }

    /** @return int the guests it asked: with no guest, every guest waiting who isn't asked yet, flagged guests too, and the ask stands */
    public function ask(MenuCourse $course, string $itemKey, ?string $guestId, DateTimeImmutable $now, User $by): int
    {
        $item = $this->serviceItemRepository->findOneOf($course, $itemKey);
        $record = $item?->runOut();

        if (null === $item || null === $record) {
            throw self::notRunOut();
        }

        $waiting = self::waitingOn($item, $this->servicePlateRepository->findOfCourse($course));
        $asks = $this->asksOf($item);
        $open = self::open($asks);
        $runOutAt = new DateTimeImmutable($record['at']);

        if (null !== $guestId) {
            $plates = $waiting[$guestId] ?? null;

            if (null === $plates || isset($open[$guestId])) {
                throw $this->invalid('guest', 'service.ask_guest_invalid');
            }

            $this->askGuest($item, $plates[0]->getGuest(), $asks[$guestId] ?? null, $runOutAt, $now, $by);

            return 1;
        }

        $asked = 0;

        foreach ($waiting as $id => $plates) {
            if (!isset($open[$id])) {
                $this->askGuest($item, $plates[0]->getGuest(), $asks[$id] ?? null, $runOutAt, $now, $by);
                ++$asked;
            }
        }

        $before = ServiceUndo::before(items: [$item]);
        $item->stand(null, true, $now, $by);
        $this->serviceUndo->recorded($course->getEvent(), 'ask', $before, ServiceUndo::none(), $by, $now);

        return $asked;
    }

    /** The guest's answer at their table: for a guest asked, or a change to their own answer while their plates are at To serve. */
    public function answer(MenuCourse $course, string $itemKey, string $guestId, ?string $withKey, DateTimeImmutable $now, User $by): void
    {
        $item = $this->serviceItemRepository->findOneOf($course, $itemKey);

        if (null === $item || ItemState::RunOut !== $item->getState()) {
            throw self::notRunOut();
        }

        $with = $this->with($course, $itemKey, $withKey);
        $ask = $this->asksOf($item)[$guestId] ?? null;
        $plates = self::waitingOn($item, $this->servicePlateRepository->findOfCourse($course))[$guestId] ?? null;

        if (true === $ask?->isOpen() && null !== $plates) {
            $this->requireFor($course, $plates[0]->getGuest(), $itemKey, $withKey, $plates);
            $this->apply($item, $plates, $with, $ask, false, true, $now, $by);

            return;
        }

        $replacement = Uuid::isValid($guestId) ? $this->serviceReplacementRepository->findOneBy(['course' => $course, 'guest' => Uuid::fromString($guestId), 'itemKey' => $itemKey]) : null;

        if (null === $replacement || !$replacement->isByGuest()) {
            throw $this->invalid('guest', 'service.answer_guest_invalid');
        }

        $this->chooseAgain($item, $guestId, $with, $ask, true, $now, $by);
    }

    /** After every service write: a standing choice reaches each new waiter without a flag, and one it can't cover raises the alert again. */
    public function settle(Event $event, DateTimeImmutable $now): void
    {
        $items = $this->serviceItemRepository->findRunOutOn($event);

        if ([] === $items) {
            return;
        }

        $plates = $this->servicePlateRepository->findOnEvent($event);

        foreach ($items as $item) {
            $waiting = self::waitingOn($item, $plates);
            $asks = $this->asksOf($item);
            $open = self::open($asks);
            $standing = $item->getStanding();
            $by = null === $standing || null === $standing['by'] ? null : $this->entityManager->find(User::class, Uuid::fromString($standing['by']));
            // A standing choice outlives the name of who made it (sc-207713), but not their account.
            $stands = null !== $standing && (null !== $by || null === $standing['by']);
            $record = $item->runOut();

            if ($stands && null !== $record && $standing['ask']) {
                foreach ($waiting as $id => $theirs) {
                    if (!isset($open[$id])) {
                        $open[$id] = $this->askGuest($item, $theirs[0]->getGuest(), $asks[$id] ?? null, new DateTimeImmutable($record['at']), $now, $by);
                    }
                }
            } elseif (null !== $standing && null !== $standing['with'] && ItemState::RunOut === $this->serviceItemRepository->findOneOf($item->getCourse(), $standing['with'])?->getState()) {
                $item->endStanding();
            } elseif ($stands && [] !== $waiting) {
                $with = $this->with($item->getCourse(), $item->getItemKey(), $standing['with']);
                $needs = $this->needsOf($waiting);

                foreach ($waiting as $id => $theirs) {
                    if (!isset($open[$id]) && !ServiceRules::isFlagged($needs[$id] ?? GuestNeeds::none()) && self::covers($item->getItemKey(), $standing['with'], $theirs)) {
                        $this->apply($item, $theirs, $with, $asks[$id] ?? null, true, false, $now, $by);
                        unset($waiting[$id]);
                    }
                }
            }

            $item->waiting(
                Vec\map(Vec\keys($waiting), static fn (int|string $id): string => (string) $id),
                Vec\map(Vec\keys($open), static fn (int|string $id): string => (string) $id),
                $now,
            );
        }
    }

    public function panel(MenuCourse $course, string $itemKey): array
    {
        $item = $this->serviceItemRepository->findOneOf($course, $itemKey);
        $record = $item?->runOut();

        if (null === $item || null === $record) {
            throw self::notRunOut();
        }

        $event = $course->getEvent();
        $nameOf = $this->rosterNames->of($event);
        $userName = function (?string $id) use ($nameOf): ?array {
            $user = null === $id ? null : $this->entityManager->find(User::class, Uuid::fromString($id));

            return null === $user ? null : ['id' => $user->getId()->toRfc4122(), 'name' => $nameOf($user)];
        };
        $stations = $this->servingStations->of($event);
        $entry = Iter\search($stations['courses'], static fn (array $one): bool => $one['course']->getId()->equals($course->getId()));
        $courseItems = $entry['items'] ?? [];
        $stops = Dict\from_entries(Vec\map($stations['stops'], static fn (array $stop): array => [$stop['id'], $stop]));
        $mine = Iter\search($courseItems, static fn (array $one): bool => $one['key'] === $itemKey);
        $states = Dict\from_entries(Vec\map($this->serviceItemRepository->findOfCourse($course), static fn (ServiceItem $one): array => [$one->getItemKey(), $one->getState()]));
        $choices = Vec\filter($courseItems, static fn (array $one): bool => $one['key'] !== $itemKey && ItemState::RunOut !== ($states[$one['key']] ?? ItemState::Ready));
        $plates = $this->servicePlateRepository->findOfCourse($course);
        $waiting = self::waitingOn($item, $plates);
        $replacements = Vec\filter($this->serviceReplacementRepository->findOfCourse($course), static fn (ServiceReplacement $one): bool => $one->getItemKey() === $itemKey && self::isOfRunOut($one, $record));
        $guests = [
            ...Vec\map(Vec\values($waiting), static fn (array $theirs): Guest => $theirs[0]->getGuest()),
            ...Vec\map($replacements, static fn (ServiceReplacement $one): Guest => $one->getGuest()),
        ];
        $needs = [] === $guests ? [] : $this->guestNeedsRecord->of($guests);
        $contains = $this->itemContains->of($course);
        $seats = self::seats($this->servingTables->of($event));
        $platesOf = Dict\group_by(Vec\filter($plates, static fn (ServicePlate $plate): bool => PlateStage::Served !== $plate->getStage()), static fn (ServicePlate $plate): string => $plate->getGuest()->getId()->toRfc4122());
        $standing = $item->getStanding();
        $asks = self::open($this->asksOf($item));
        $covers = static fn (?string $withKey): int => Iter\count(Dict\filter_with_key(
            $waiting,
            static fn (string $id, array $theirs): bool => !isset($asks[$id]) && !ServiceRules::isFlagged($needs[$id] ?? GuestNeeds::none()) && self::covers($itemKey, $withKey, $theirs),
        ));
        $guestRow = static function (Guest $guest) use ($needs, $seats, $platesOf, $choices, $contains): array {
            $id = $guest->getId()->toRfc4122();
            $guestNeeds = $needs[$id] ?? GuestNeeds::none();
            $has = Vec\unique(Vec\flat_map($platesOf[$id] ?? [], static fn (ServicePlate $plate): array => Vec\map($plate->getItems(), static fn (array $one): string => $one['key'])));

            return [
                'guestId' => $id,
                'name' => $guest->getFullName(),
                'table' => $seats[$id]['table'] ?? null,
                'seat' => $seats[$id]['seat'] ?? null,
                'flags' => ServiceRules::flags($guestNeeds),
                'has' => $has,
                'refused' => Dict\filter_nulls(Dict\from_entries(Vec\map($choices, static fn (array $one): array => [$one['key'], self::refusedBy($guestNeeds, $contains[$one['key']] ?? null)]))),
            ];
        };
        $rows = Vec\map(Vec\values($waiting), static function (array $theirs) use ($guestRow, $itemKey, $asks): array {
            $order = Iter\search($theirs, static fn (ServicePlate $plate): bool => $plate->isOrder());
            $guest = $theirs[0]->getGuest();

            return [...$guestRow($guest), 'askedAt' => ($asks[$guest->getId()->toRfc4122()] ?? null)?->getAskedAt()->format(\DATE_RFC3339_EXTENDED), 'emptied' => null !== $order && Iter\count($order->getItems()) <= 1 && Iter\contains(Vec\map($order->getItems(), static fn (array $one): string => $one['key']), $itemKey)];
        });

        return [
            'item' => ['key' => $itemKey, 'name' => $mine['name'] ?? null, 'course' => ['id' => $course->getId()->toRfc4122(), 'name' => $course->getName()], 'station' => null === $mine ? null : $stops[$mine['stop']] ?? null],
            'runOut' => ['at' => $record['at'], 'by' => $userName($record['by'])],
            'standing' => null === $standing ? null : ['with' => $standing['with'], 'ask' => $standing['ask'], 'at' => $standing['at'], 'by' => $userName($standing['by'])],
            'ask' => ['covers' => Iter\count(Vec\filter(Vec\keys($waiting), static fn (int|string $id): bool => !isset($asks[(string) $id])))],
            'asking' => $this->asking($item, $waiting),
            'choices' => Vec\map($choices, static fn (array $one): array => ['key' => $one['key'], 'name' => $one['name'], 'covers' => $covers($one['key'])]),
            'without' => ['covers' => $covers(null)],
            'waiting' => Vec\sort_by($rows, static fn (array $row): array => [ServiceRules::isFlagged($needs[$row['guestId']] ?? GuestNeeds::none()) ? 0 : 1, $seats[$row['guestId']]['order'] ?? \PHP_INT_MAX]),
            'changed' => Vec\map(
                Vec\sort_by($replacements, static fn (ServiceReplacement $one): int => $seats[$one->getGuest()->getId()->toRfc4122()]['order'] ?? \PHP_INT_MAX),
                function (ServiceReplacement $one) use ($guestRow, $userName): array {
                    $changed = Vec\filter_nulls(Vec\map($one->getPlates(), fn (string $id): ?ServicePlate => $this->servicePlateRepository->find(Uuid::fromString($id))));

                    return [
                        ...$guestRow($one->getGuest()),
                        'with' => $one->getWithKey(),
                        'withName' => $one->getWithName(),
                        'bulk' => $one->isBulk(),
                        'byGuest' => $one->isByGuest(),
                        'at' => $one->getAt()->format(\DATE_RFC3339_EXTENDED),
                        'by' => $userName($one->getBy()?->getId()->toRfc4122()),
                        'canChoose' => Iter\count($changed) === Iter\count($one->getPlates()) && Iter\all($changed, static fn (ServicePlate $plate): bool => PlateStage::ToServe === $plate->getStage() && null === $plate->getTray()),
                    ];
                },
            ),
        ];
    }

    /** @return array<string, list<array{item: string, with: ?string, withName: ?string, at: string, by: ?string, byGuest: bool, plates: list<string>}>> by guest id */
    public function replacementsOf(MenuCourse $course): array
    {
        return Dict\map(
            Dict\group_by($this->serviceReplacementRepository->findOfCourse($course), static fn (ServiceReplacement $one): string => $one->getGuest()->getId()->toRfc4122()),
            static fn (array $theirs): array => Vec\map($theirs, static fn (ServiceReplacement $one): array => [
                'item' => $one->getItemKey(),
                'with' => $one->getWithKey(),
                'withName' => $one->getWithName(),
                'at' => $one->getAt()->format(\DATE_RFC3339_EXTENDED),
                'by' => $one->getBy()?->getId()->toRfc4122(),
                'byGuest' => $one->isByGuest(),
                'plates' => $one->getPlates(),
            ]),
        );
    }

    /**
     * @param ?list<string> $contains
     *
     * @return ?Refused an allergen it contains, or any allergen when what it contains is not stated
     */
    public static function refusedBy(GuestNeeds $needs, ?array $contains): ?array
    {
        $allergens = MealAllergens::of($needs);

        if ([] === $allergens) {
            return null;
        }

        if (null === $contains) {
            return ['why' => 'notStated'];
        }

        $hit = Iter\first(MealAllergens::against($contains, $allergens));

        return null === $hit ? null : ['why' => 'allergen', 'flag' => $hit];
    }

    /** @return ?Item the item it is served as, refused with a 422 if it isn't the course's or is run out itself */
    private function with(MenuCourse $course, string $itemKey, ?string $withKey): ?array
    {
        if (null === $withKey) {
            return null;
        }

        $entry = Iter\search($this->servingStations->of($course->getEvent())['courses'], static fn (array $one): bool => $one['course']->getId()->equals($course->getId()));
        $item = Iter\search($entry['items'] ?? [], static fn (array $one): bool => $one['key'] === $withKey);

        if (null === $item || $withKey === $itemKey || ItemState::RunOut === $this->serviceItemRepository->findOneOf($course, $withKey)?->getState()) {
            throw $this->invalid('with', 'service.replacement_invalid');
        }

        return ['key' => $item['key'], 'name' => $item['name']];
    }

    private function nameOf(MenuCourse $course, string $itemKey): ?string
    {
        $entry = Iter\search($this->servingStations->of($course->getEvent())['courses'], static fn (array $one): bool => $one['course']->getId()->equals($course->getId()));

        return Iter\search($entry['items'] ?? [], static fn (array $one): bool => $one['key'] === $itemKey)['name'] ?? null;
    }

    /** @param list<ServicePlate> $plates a guest's, which a choice changes unless one has the item already, or without would empty their order */
    private static function covers(string $itemKey, ?string $withKey, array $plates): bool
    {
        if (null === $withKey) {
            return !Iter\any($plates, static fn (ServicePlate $plate): bool => $plate->isOrder() && self::emptiedBy($plate, $itemKey));
        }

        return !Iter\any($plates, static fn (ServicePlate $plate): bool => Iter\any($plate->getItems(), static fn (array $one): bool => $one['key'] === $withKey));
    }

    private static function emptiedBy(ServicePlate $plate, string $itemKey): bool
    {
        return [] === Vec\filter($plate->getItems(), static fn (array $one): bool => $one['key'] !== $itemKey);
    }

    /** @param list<ServicePlate> $plates */
    private function requireFor(MenuCourse $course, Guest $guest, string $itemKey, ?string $withKey, array $plates): void
    {
        if (null === $withKey) {
            if (Iter\any($plates, static fn (ServicePlate $plate): bool => $plate->isOrder() && self::emptiedBy($plate, $itemKey))) {
                throw new ApiException(ErrorCode::PlateEmpty, 'service.plate_empty');
            }

            return;
        }

        if (!self::covers($itemKey, $withKey, $plates)) {
            throw $this->invalid('with', 'service.replacement_on_plate');
        }

        $needs = $this->guestNeedsRecord->of([$guest])[$guest->getId()->toRfc4122()] ?? GuestNeeds::none();

        if (null !== self::refusedBy($needs, $this->itemContains->of($course)[$withKey] ?? null)) {
            throw new ApiException(ErrorCode::ItemNotForGuest, 'service.item_not_for_guest');
        }
    }

    /** @param list<ServicePlate> $plates
     *  @param ?Item $with */
    private function apply(ServiceItem $item, array $plates, ?array $with, ?ServiceAsk $ask, bool $bulk, bool $byGuest, DateTimeImmutable $now, ?User $by): void
    {
        $itemKey = $item->getItemKey();
        $before = ServiceUndo::before(plates: $plates);
        $kept = [];

        foreach ($plates as $plate) {
            $plate->replace($itemKey, $with);

            if (!$plate->isOrder() && [] === $plate->getItems()) {
                $this->entityManager->remove($plate);
            } else {
                $kept[] = $plate->getId()->toRfc4122();
            }
        }

        $ended = $byGuest ? AskEnd::Answered : AskEnd::LeadChose;

        if (null !== $ask && $ended !== $ask->getEnded()) {
            $ask->end($ended, $now);
        }

        $guest = $plates[0]->getGuest();
        $this->record($item->getCourse(), $guest, $itemKey, $with, $kept, $bulk, $byGuest, $now, $by);
        $this->serviceUndo->recorded($item->getEvent(), $byGuest ? 'answer' : 'replace', $before, ServiceUndo::none(), $by, $now);
    }

    /** @param RunOutRecord $record */
    private static function isOfRunOut(ServiceReplacement $replacement, array $record): bool
    {
        return $replacement->getAt() >= new DateTimeImmutable($record['at']);
    }

    /** @param ?Item $with for a guest changed since the item last ran out, while every plate it changed is still at To serve */
    private function chooseAgain(ServiceItem $item, string $guestId, ?array $with, ?ServiceAsk $ask, bool $byGuest, DateTimeImmutable $now, User $by): void
    {
        $itemKey = $item->getItemKey();
        $course = $item->getCourse();
        $replacement = Uuid::isValid($guestId) ? $this->serviceReplacementRepository->findOneBy(['course' => $course, 'guest' => Uuid::fromString($guestId), 'itemKey' => $itemKey]) : null;

        if (null === $replacement) {
            throw $this->invalid('guest', 'service.replacement_guest_invalid');
        }

        $record = $item->runOut();

        if (null === $record || !self::isOfRunOut($replacement, $record)) {
            throw $this->invalid('guest', 'service.replacement_final');
        }

        $plates = Vec\filter_nulls(Vec\map($replacement->getPlates(), fn (string $id): ?ServicePlate => $this->servicePlateRepository->find(Uuid::fromString($id))));

        if ([] === $plates || Iter\count($plates) !== Iter\count($replacement->getPlates()) || !Iter\all($plates, static fn (ServicePlate $plate): bool => PlateStage::ToServe === $plate->getStage() && null === $plate->getTray())) {
            throw new ApiException(ErrorCode::PlateStageInvalid, 'service.plate_stage_invalid');
        }

        $was = $replacement->getWithKey();
        $runOut = ['key' => $itemKey, 'name' => $this->nameOf($course, $itemKey)];
        foreach ($plates as $plate) {
            if (null === $was) {
                $plate->addItem($runOut);
            } else {
                $plate->replace($was, $runOut);
            }
        }

        $this->requireFor($course, $replacement->getGuest(), $itemKey, $with['key'] ?? null, $plates);
        $this->apply($item, $plates, $with, $ask, false, $byGuest, $now, $by);
    }

    /** @param list<string> $plates
     *  @param ?Item $with */
    private function record(MenuCourse $course, Guest $guest, string $itemKey, ?array $with, array $plates, bool $bulk, bool $byGuest, DateTimeImmutable $now, ?User $by): void
    {
        $kept = $this->serviceReplacementRepository->findOneBy(['course' => $course, 'guest' => $guest, 'itemKey' => $itemKey]);

        if (null !== $kept) {
            $kept->chooseAgain($with['key'] ?? null, $with['name'] ?? null, $plates, $byGuest, $now, $by);

            return;
        }

        $this->entityManager->persist(new ServiceReplacement($course, $guest, $itemKey, $with['key'] ?? null, $with['name'] ?? null, $plates, $bulk, $byGuest, $now, $by));
    }

    /** @return array<string, ServiceAsk> the item's asks since it last ran out, ended ones too, by guest id */
    private function asksOf(ServiceItem $item): array
    {
        $record = $item->runOut();
        $asks = null === $record ? [] : $this->serviceAskRepository->findOfRunOut($item, new DateTimeImmutable($record['at']));

        return Dict\from_entries(Vec\map($asks, static fn (ServiceAsk $ask): array => [$ask->getGuest()->getId()->toRfc4122(), $ask]));
    }

    /** @param array<string, ServiceAsk> $asks
     *  @return array<string, ServiceAsk> */
    private static function open(array $asks): array
    {
        return Dict\filter($asks, static fn (ServiceAsk $ask): bool => $ask->isOpen());
    }

    private function askGuest(ServiceItem $item, Guest $guest, ?ServiceAsk $ended, DateTimeImmutable $runOutAt, DateTimeImmutable $now, ?User $by): ServiceAsk
    {
        if (null !== $ended) {
            $ended->reopen($now, $by);

            return $ended;
        }

        $ask = new ServiceAsk($item, $guest, $runOutAt, $now, $by);
        $this->entityManager->persist($ask);

        return $ask;
    }

    /**
     * @param array<string, list<ServicePlate>> $waiting
     *
     * @return ?array{chosen: int, asked: int} while anyone waiting on the item is asked: everyone asked about it since it last ran out, less those a person then chose for, and those of them who answered
     */
    public function asking(ServiceItem $item, array $waiting): ?array
    {
        $record = $item->runOut();

        if (null === $record) {
            return null;
        }

        $asks = $this->serviceAskRepository->findOfRunOut($item, new DateTimeImmutable($record['at']));

        if (!Iter\any($asks, static fn (ServiceAsk $ask): bool => $ask->isOpen() && isset($waiting[$ask->getGuest()->getId()->toRfc4122()]))) {
            return null;
        }

        $counted = Vec\filter($asks, static fn (ServiceAsk $ask): bool => AskEnd::LeadChose !== $ask->getEnded());

        return ['chosen' => Iter\count(Vec\filter($counted, static fn (ServiceAsk $ask): bool => AskEnd::Answered === $ask->getEnded())), 'asked' => Iter\count($counted)];
    }

    /** @return list<array<string, mixed>> the item's asks since it last ran out, or in its last run out once it is available again, each with what Choose for {name} would offer the guest */
    public function asksRead(ServiceItem $item): array
    {
        $last = $item->getRunOuts()[Iter\count($item->getRunOuts()) - 1] ?? null;
        $asks = null === $last ? [] : $this->serviceAskRepository->findOfRunOut($item, new DateTimeImmutable($last['at']));

        if ([] === $asks) {
            return [];
        }

        $course = $item->getCourse();
        $itemKey = $item->getItemKey();
        $states = Dict\from_entries(Vec\map($this->serviceItemRepository->findOfCourse($course), static fn (ServiceItem $one): array => [$one->getItemKey(), $one->getState()]));
        $entry = Iter\search($this->servingStations->of($course->getEvent())['courses'], static fn (array $one): bool => $one['course']->getId()->equals($course->getId()));
        $choices = Vec\filter(Vec\map($entry['items'] ?? [], static fn (array $one): string => $one['key']), static fn (string $key): bool => $key !== $itemKey && ItemState::RunOut !== ($states[$key] ?? ItemState::Ready));
        $platesOf = Dict\group_by(
            Vec\filter($this->servicePlateRepository->findOfCourse($course), static fn (ServicePlate $plate): bool => PlateStage::Served !== $plate->getStage()),
            static fn (ServicePlate $plate): string => $plate->getGuest()->getId()->toRfc4122(),
        );
        $needs = $this->guestNeedsRecord->of(Vec\map($asks, static fn (ServiceAsk $ask): Guest => $ask->getGuest()));
        $contains = $this->itemContains->of($course);

        return Vec\map($asks, static function (ServiceAsk $ask) use ($itemKey, $choices, $platesOf, $needs, $contains): array {
            $id = $ask->getGuest()->getId()->toRfc4122();
            $theirs = $platesOf[$id] ?? [];
            $order = Iter\search($theirs, static fn (ServicePlate $plate): bool => $plate->isOrder());
            $guestNeeds = $needs[$id] ?? GuestNeeds::none();
            $orderKeys = null === $order ? [] : Vec\map($order->getItems(), static fn (array $one): string => $one['key']);

            return [
                'guestId' => $id,
                'at' => $ask->getAskedAt()->format(\DATE_RFC3339_EXTENDED),
                'by' => $ask->getAskedBy()?->getId()->toRfc4122(),
                'endedAt' => $ask->getEndedAt()?->format(\DATE_RFC3339_EXTENDED),
                'ended' => $ask->getEnded()?->value,
                'has' => Vec\unique(Vec\flat_map($theirs, static fn (ServicePlate $plate): array => Vec\map($plate->getItems(), static fn (array $one): string => $one['key']))),
                'refused' => Dict\filter_nulls(Dict\from_entries(Vec\map($choices, static fn (string $key): array => [$key, self::refusedBy($guestNeeds, $contains[$key] ?? null)]))),
                'emptied' => [$itemKey] === $orderKeys,
            ];
        });
    }

    /** @param array<string, list<ServicePlate>> $waiting
     *  @return array<string, GuestNeeds> */
    private function needsOf(array $waiting): array
    {
        $guests = Vec\map(Vec\values($waiting), static fn (array $theirs): Guest => $theirs[0]->getGuest());

        return [] === $guests ? [] : $this->guestNeedsRecord->of($guests);
    }

    /** @param list<ServingTable> $tables
     *  @return array<string, array{table: array{key: string, name: ?string}, seat: string, order: int}> */
    private static function seats(array $tables): array
    {
        $seats = [];
        $order = 0;

        foreach ($tables as $table) {
            foreach ($table->guests as $at) {
                $seats[$at['guest']->getId()->toRfc4122()] = ['table' => ['key' => $table->key, 'name' => $table->name], 'seat' => $at['seat'], 'order' => $order++];
            }
        }

        return $seats;
    }

    private function invalid(string $field, string $message): ApiException
    {
        return ApiException::validation([['propertyPath' => $field, 'message' => $this->translator->trans($message), 'code' => ErrorCode::ValidationFailed->value]]);
    }
}
