<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Menu\Interfaces\ServingStationsInterface;
use App\Domain\Menu\Pick\MealAllergens;
use App\Domain\Menu\Pick\ServedMeals;
use App\Domain\Service\Model\PlatePick;
use App\Domain\Service\Model\ServingTable;
use App\Domain\Staff\Station\ServiceTables;
use App\Entity\Guest;
use App\Entity\MenuCourse;
use App\Entity\MenuDish;
use App\Entity\MenuDishChoice;
use App\Entity\MenuDishVariant;
use App\Entity\PlateChange;
use App\Entity\ServiceFiring;
use App\Entity\ServicePlate;
use App\Entity\User;
use App\Enum\MealAnswerKind;
use App\Enum\PlateStage;
use App\Http\Access\Grants;
use App\Repository\MenuDishChoiceRepository;
use App\Repository\MenuDishRepository;
use App\Repository\MenuDishVariantRepository;
use App\Repository\PlateChangeRepository;
use App\Repository\ServiceFiringRepository;
use App\Repository\ServicePlateRepository;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/**
 * @phpstan-type Refused array{why: 'allergen', flag: string}|array{why: 'notStated'}
 * @phpstan-type Option array{dish: string, variant: ?string, name: string, variantName: ?string, contains: ?list<string>, suitable: list<string>, choices: list<string>, refused: ?Refused}
 * @phpstan-type CourseOptions array{id: string, name: string, fired: bool, stage: ?string, now: array{name: string, variant: ?string}|null, changeable: bool, dishes: list<Option>}
 * @phpstan-type Card array{now: array{name: string, variant: ?string}|null, flags: array{allergens: list<string>, allergenOther: ?string, diet: list<string>, dietOther: ?string}, blocked: ?string}
 * @phpstan-type SeatOptions array{seat: string, guestId: string, name: ?string, flags: array{allergens: list<string>, allergenOther: ?string, diet: list<string>, dietOther: ?string}, courses: list<CourseOptions>}
 */
final readonly class PlateOptions
{
    public function __construct(
        private ServingStationsInterface $servingStations,
        private ServiceTables $serviceTables,
        private GuestNeedsRecord $guestNeedsRecord,
        private ServedMeals $servedMeals,
        private MenuDishRepository $menuDishRepository,
        private MenuDishVariantRepository $menuDishVariantRepository,
        private MenuDishChoiceRepository $menuDishChoiceRepository,
        private PlateChangeRepository $plateChangeRepository,
        private ServiceFiringRepository $serviceFiringRepository,
        private ServicePlateRepository $servicePlateRepository,
    ) {
    }

    /** @return list<SeatOptions> */
    public function of(ServingTable $table, Grants $grants, User $viewer): array
    {
        $guests = Vec\map($table->guests, static fn (array $at): Guest => $at['guest']);

        if ([] === $guests) {
            return [];
        }

        $event = $guests[0]->getEvent();
        $courses = Vec\map($this->servingStations->of($event)['courses'], static fn (array $entry): MenuCourse => $entry['course']);
        $fired = Vec\map($this->serviceFiringRepository->findAtTable($event, $table->key), static fn (ServiceFiring $firing): string => $firing->getCourse()->getId()->toRfc4122());
        $needs = $this->guestNeedsRecord->of($guests);
        $answers = $this->servedMeals->of($guests)['answers'];
        $orders = $this->ordersOf($guests);
        $changes = $this->latestChanges($guests);
        $named = $this->serviceTables->mayWriteAt($grants, $viewer, $table->section);
        $menu = [];

        foreach ($courses as $course) {
            $menu[$course->getId()->toRfc4122()] = $this->picks($course);
        }

        return Vec\map($table->guests, function (array $at) use ($courses, $fired, $needs, $answers, $orders, $changes, $named, $menu): array {
            $guest = $at['guest'];
            $id = $guest->getId()->toRfc4122();
            $theirNeeds = $needs[$id] ?? GuestNeeds::none();
            $theirOrders = $orders[$id] ?? [];

            return [
                'seat' => $at['seat'],
                'guestId' => $id,
                'name' => $named ? $guest->getFullName() : null,
                'flags' => ServiceRules::flags($theirNeeds),
                'courses' => Vec\map($courses, function (MenuCourse $course) use ($fired, $theirNeeds, $answers, $menu, $theirOrders, $changes, $id): array {
                    $courseId = $course->getId()->toRfc4122();
                    $order = self::orderOf($theirOrders, $course);
                    $now = $this->nowFrom($course, $changes[self::changeKey($id, $courseId)] ?? null, self::answered($answers[$id] ?? [], $course));
                    $open = self::stillOpen($order);

                    return [
                        'id' => $courseId,
                        'name' => $course->getName(),
                        'fired' => Iter\contains($fired, $courseId),
                        'stage' => $order?->getStage()->value,
                        'now' => $now?->named(),
                        'changeable' => $open,
                        'dishes' => !$open ? [] : Vec\map(
                            Vec\filter($menu[$courseId], static fn (array $one): bool => !$one['pick']->is($now)),
                            static fn (array $one): array => [
                                'dish' => $one['pick']->dish->getId()->toRfc4122(),
                                'variant' => $one['pick']->variant?->getId()->toRfc4122(),
                                'name' => $one['pick']->dish->getName(),
                                'variantName' => $one['pick']->variant?->getName(),
                                'contains' => $one['pick']->contains(),
                                'suitable' => $one['pick']->suitable(),
                                'choices' => $one['choices'],
                                'refused' => self::refusedBy($theirNeeds, $one['pick']),
                            ],
                        ),
                    ];
                }),
            ];
        });
    }

    /** Why Done can't make the change now: the order has left To serve, or a flag rules the dish out. */
    public function blocked(Guest $guest, MenuDish $dish, ?MenuDishVariant $variant): ?string
    {
        $needs = $this->guestNeedsRecord->of([$guest])[$guest->getId()->toRfc4122()] ?? GuestNeeds::none();

        return self::blockedBy(self::orderOf($this->servicePlateRepository->findOrdersOf($guest), $dish->getCourse()), $needs, new PlatePick($dish, $variant));
    }

    /**
     * @template K of array-key
     *
     * @param array<K, array{guest: Guest, dish: MenuDish, variant: ?MenuDishVariant}> $asked
     *
     * @return array<K, Card>
     */
    public function cards(array $asked): array
    {
        $guests = Vec\unique_by(Vec\map($asked, static fn (array $one): Guest => $one['guest']), static fn (Guest $guest): string => $guest->getId()->toRfc4122());

        if ([] === $guests) {
            return [];
        }

        $needs = $this->guestNeedsRecord->of($guests);
        $answers = $this->servedMeals->of($guests)['answers'];
        $orders = $this->ordersOf($guests);
        $changes = $this->latestChanges($guests);

        return Dict\map($asked, function (array $one) use ($needs, $answers, $orders, $changes): array {
            $id = $one['guest']->getId()->toRfc4122();
            $course = $one['dish']->getCourse();
            $theirNeeds = $needs[$id] ?? GuestNeeds::none();

            return [
                'now' => $this->nowFrom($course, $changes[self::changeKey($id, $course->getId()->toRfc4122())] ?? null, self::answered($answers[$id] ?? [], $course))?->named(),
                'flags' => ServiceRules::flags($theirNeeds),
                'blocked' => self::blockedBy(self::orderOf($orders[$id] ?? [], $course), $theirNeeds, new PlatePick($one['dish'], $one['variant'])),
            ];
        });
    }

    /** @param array{dish: string, variant: ?string}|null $answer */
    private function nowFrom(MenuCourse $course, ?PlateChange $change, ?array $answer): ?PlatePick
    {
        if (null !== $change) {
            return new PlatePick($change->getDish(), $change->getVariant());
        }

        if (null === $answer) {
            return null;
        }

        $eventId = $course->getEvent()->getId();
        $dish = $this->menuDishRepository->findOneInEvent($eventId, Uuid::fromString($answer['dish']));
        $variant = null === $answer['variant'] || !Uuid::isValid($answer['variant']) ? null : $this->menuDishVariantRepository->findOneInEvent($eventId, Uuid::fromString($answer['variant']));

        return null === $dish ? null : new PlatePick($dish, $variant);
    }

    /** @param list<Guest> $guests */
    private function ordersOf(array $guests): array
    {
        $orders = [];

        foreach ($this->servicePlateRepository->findOrdersOfGuests($guests) as $order) {
            $orders[$order->getGuest()->getId()->toRfc4122()][] = $order;
        }

        return $orders;
    }

    /** @param list<Guest> $guests */
    private function latestChanges(array $guests): array
    {
        $latest = [];

        foreach ($this->plateChangeRepository->findOfGuests($guests) as $change) {
            $latest[self::changeKey($change->getGuest()->getId()->toRfc4122(), $change->getCourse()->getId()->toRfc4122())] = $change;
        }

        return $latest;
    }

    private static function changeKey(string $guest, string $course): string
    {
        return $guest . ' ' . $course;
    }

    private static function blockedBy(?ServicePlate $order, GuestNeeds $needs, PlatePick $pick): ?string
    {
        if (!self::stillOpen($order)) {
            return 'stage';
        }

        return null === self::refusedBy($needs, $pick) ? null : 'flag';
    }

    /** @return list<array{pick: PlatePick, choices: list<string>}> */
    private function picks(MenuCourse $course): array
    {
        return Vec\flat_map($this->menuDishRepository->findOnCourse($course), function (MenuDish $dish): array {
            $choices = Vec\filter(
                Vec\map($this->menuDishChoiceRepository->findOnDish($dish), static fn (MenuDishChoice $choice): string => $choice->getQuestion()),
                static fn (string $question): bool => '' !== $question,
            );
            $variants = $this->menuDishVariantRepository->findOnDish($dish);

            return [] === $variants
                ? [['pick' => new PlatePick($dish, null), 'choices' => $choices]]
                : Vec\map($variants, static fn (MenuDishVariant $variant): array => ['pick' => new PlatePick($dish, $variant), 'choices' => $choices]);
        });
    }

    /** @return ?Refused */
    private static function refusedBy(GuestNeeds $needs, PlatePick $pick): ?array
    {
        $allergens = MealAllergens::of($needs);

        if ([] === $allergens) {
            return null;
        }

        $contains = $pick->contains();

        if (null === $contains) {
            return ['why' => 'notStated'];
        }

        $hit = Iter\first(MealAllergens::against($contains, $allergens));

        return null === $hit ? null : ['why' => 'allergen', 'flag' => $hit];
    }

    /**
     * @param list<array{course: string, answer: string, dish: ?string, variant: ?string, ...}> $answers
     *
     * @return array{dish: string, variant: ?string}|null
     */
    private static function answered(array $answers, MenuCourse $course): ?array
    {
        $answer = Iter\search($answers, static fn (array $one): bool => $one['course'] === $course->getId()->toRfc4122());

        if (null === $answer || null === $answer['dish'] || MealAnswerKind::Skipped->value === $answer['answer'] || !Uuid::isValid($answer['dish'])) {
            return null;
        }

        return ['dish' => $answer['dish'], 'variant' => $answer['variant']];
    }

    /** @param list<ServicePlate> $orders */
    private static function orderOf(array $orders, MenuCourse $course): ?ServicePlate
    {
        return Iter\search($orders, static fn (ServicePlate $plate): bool => $plate->getCourse()->getId()->equals($course->getId()));
    }

    /** A plate sent back is at To serve again, and a guest with no order yet can always change. */
    private static function stillOpen(?ServicePlate $order): bool
    {
        return null === $order || PlateStage::ToServe === $order->getStage();
    }
}
