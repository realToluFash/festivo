<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Domain\Service\Model\ServingTable;
use App\Entity\Event;
use App\Entity\MenuCourse;
use App\Entity\ScheduleItem;
use App\Entity\ServiceCue;
use App\Entity\ServiceFiring;
use App\Entity\ServicePlate;
use App\Enum\PlateStage;
use App\Enum\ServicePhase;
use App\Repository\MenuCourseRepository;
use App\Repository\ScheduleItemRepository;
use App\Repository\ServiceCueRepository;
use App\Repository\ServiceFiringRepository;
use App\Repository\ServicePlateRepository;
use App\Repository\ServiceRunRepository;
use DateTimeImmutable;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** The room as Service shows it (sc-4009): the phase, the course it is on, which tables each course is fired at, and the two cues to fire the next. */
final readonly class ServiceRoom
{
    public const int HOLD_SECONDS = 300;

    public function __construct(
        private ServiceRunRepository $serviceRunRepository,
        private MenuCourseRepository $menuCourseRepository,
        private ServingTables $servingTables,
        private ServiceFiringRepository $serviceFiringRepository,
        private ServicePlateRepository $servicePlateRepository,
        private ServiceCueRepository $serviceCueRepository,
        private ScheduleItemRepository $scheduleItemRepository,
        private ClockInterface $clock,
    ) {
    }

    /** @return array<string, mixed> */
    public function of(Event $event): array
    {
        $now = $this->clock->now();
        $run = $this->serviceRunRepository->findOneOf($event);
        $phase = ServicePhases::ofRun($event, $run, $now);
        $courses = $this->menuCourseRepository->findOnEvent($event);
        $tables = $this->servingTables->of($event);
        $firings = $this->serviceFiringRepository->findOnEvent($event);
        $firedAt = self::firedAt(...$firings);
        $cues = Dict\from_entries(Vec\map($this->serviceCueRepository->findOnEvent($event), static fn (ServiceCue $cue): array => [$cue->getCourse()->getId()->toRfc4122(), $cue]));
        $current = $run?->getCourse();
        $index = self::indexOf($courses, $current);
        $prompt = ServicePhase::On === $phase ? $this->prompt($courses, $tables, $firings, $cues) : null;
        $next = null === $index ? null : $courses[$index + 1] ?? null;
        $suggestion = ServicePhase::On === $phase && null !== $current && null !== $next && true !== $prompt?->getId()->equals($next->getId())
            ? $this->suggestion($current, $next, $cues[$next->getId()->toRfc4122()] ?? null, $firedAt, ...$tables)
            : null;

        return [
            'phase' => $phase->value,
            'startedAt' => $run?->getStartedAt()->format(\DATE_RFC3339_EXTENDED),
            'endedAt' => $run?->getEndedAt()?->format(\DATE_RFC3339_EXTENDED),
            'course' => null === $run || null === $current || null === $index ? null : [
                'id' => $current->getId()->toRfc4122(),
                'name' => $current->getName(),
                'number' => $index + 1,
                'since' => $run->getCourseSince()->format(\DATE_RFC3339_EXTENDED),
            ],
            'courses' => Vec\map_with_key($courses, static fn (int $i, MenuCourse $course): array => [
                'id' => $course->getId()->toRfc4122(),
                'name' => $course->getName(),
                'number' => $i + 1,
                'suggestAt' => $course->getSuggestAt(),
                'firedAt' => self::firstOf($firedAt[$course->getId()->toRfc4122()] ?? []),
            ]),
            'tables' => Vec\map($tables, static fn (ServingTable $table): array => [
                'key' => $table->key,
                'kind' => $table->kind,
                'name' => $table->name,
                'seats' => $table->seats,
                'section' => null === $table->section ? null : ['id' => $table->section->getId()->toRfc4122(), 'name' => $table->section->getName()],
                'seated' => Iter\count($table->guests),
                'fired' => Dict\filter_nulls(Dict\map($firedAt, static fn (array $at): ?string => $at[$table->key] ?? null)),
            ]),
            'sections' => self::sections(...$tables),
            'suggestion' => null === $suggestion || null === $next ? null : [
                'course' => ['id' => $next->getId()->toRfc4122(), 'name' => $next->getName()],
                'after' => ['id' => $current?->getId()->toRfc4122(), 'name' => $current?->getName()],
                'served' => $suggestion['served'],
                'of' => $suggestion['of'],
                'heldUntil' => $suggestion['heldUntil'],
            ],
            'prompt' => null === $prompt ? null : [
                'course' => ['id' => $prompt->getId()->toRfc4122(), 'name' => $prompt->getName()],
                'item' => $this->itemOf($prompt),
            ],
        ];
    }

    /** @param list<MenuCourse> $courses */
    public static function indexOf(array $courses, ?MenuCourse $course): ?int
    {
        foreach ($courses as $i => $one) {
            if (null !== $course && $one->getId()->equals($course->getId())) {
                return $i;
            }
        }

        return null;
    }

    /**
     * @param array<string, array<string, string>> $firedAt
     *
     * @return ?array{served: int, of: int, heldUntil: ?string}
     */
    private function suggestion(MenuCourse $current, MenuCourse $next, ?ServiceCue $cue, array $firedAt, ServingTable ...$tables): ?array
    {
        $plates = $this->servicePlateRepository->findOfCourse($current);
        $orders = Dict\from_entries(Vec\map(Vec\filter($plates, static fn (ServicePlate $plate): bool => $plate->isOrder()), static fn (ServicePlate $plate): array => [$plate->getGuest()->getId()->toRfc4122(), $plate]));
        $owing = Dict\from_keys(
            Vec\unique(Vec\map(Vec\filter($plates, static fn (ServicePlate $plate): bool => !$plate->isOrder() && PlateStage::Served !== $plate->getStage()), static fn (ServicePlate $plate): string => $plate->getGuest()->getId()->toRfc4122())),
            static fn (): true => true,
        );
        $fired = $firedAt[$current->getId()->toRfc4122()] ?? [];
        $share = ServiceCueRules::share(Vec\map($tables, static fn (ServingTable $table): array => [
            'fired' => Iter\contains_key($fired, $table->key),
            'due' => Vec\filter_nulls(Vec\map($table->guests, static function (array $at) use ($orders, $owing): ?bool {
                $guest = $at['guest'];
                $order = $orders[$guest->getId()->toRfc4122()] ?? null;

                return !$guest->hasArrived() || null === $order ? null : PlateStage::Served === $order->getStage() && !Iter\contains_key($owing, $guest->getId()->toRfc4122());
            })),
        ]));

        if (!ServiceCueRules::reaches($share['served'], $share['of'], $next->getSuggestAt())) {
            return null;
        }

        $held = $cue?->getHeldUntil();

        return [...$share, 'heldUntil' => null !== $held && $held > $this->clock->now() ? $held->format(\DATE_RFC3339_EXTENDED) : null];
    }

    /**
     * @param list<MenuCourse>          $courses
     * @param list<ServingTable>        $tables
     * @param list<ServiceFiring>       $firings
     * @param array<string, ServiceCue> $cues
     */
    private function prompt(array $courses, array $tables, array $firings, array $cues): ?MenuCourse
    {
        $seated = Vec\map(Vec\filter($tables, static fn (ServingTable $table): bool => [] !== $table->guests), static fn (ServingTable $table): string => $table->key);

        // Answered by Not now, or by a fire of the course since its item started.
        return Iter\search($courses, function (MenuCourse $course) use ($firings, $cues, $seated): bool {
            $item = $this->scheduleItemRepository->findOneByCourse($course);
            $started = $item?->getStartedAt();

            if (null === $started || null !== ($cues[$course->getId()->toRfc4122()] ?? null)?->getPromptDismissedAt()) {
                return false;
            }

            $ofCourse = Vec\filter($firings, static fn (ServiceFiring $firing): bool => $firing->getCourse()->getId()->equals($course->getId()));
            $answered = Iter\any($ofCourse, static fn (ServiceFiring $firing): bool => $firing->getFiredAt() >= $started);
            $everywhere = Iter\all($seated, static fn (string $key): bool => Iter\any($ofCourse, static fn (ServiceFiring $firing): bool => $firing->getTableKey() === $key));

            return !$answered && !$everywhere;
        });
    }

    /** @return array{id: string, title: string} */
    private function itemOf(MenuCourse $course): array
    {
        $item = $this->scheduleItemRepository->findOneByCourse($course);

        return $item instanceof ScheduleItem ? ['id' => $item->getId()->toRfc4122(), 'title' => $item->getTitle()] : ['id' => '', 'title' => ''];
    }

    /** @return array<string, array<string, string>> */
    private static function firedAt(ServiceFiring ...$firings): array
    {
        $at = [];

        foreach ($firings as $firing) {
            $at[$firing->getCourse()->getId()->toRfc4122()][$firing->getTableKey()] = $firing->getFiredAt()->format(\DATE_RFC3339_EXTENDED);
        }

        return $at;
    }

    /** @param array<string, string> $at */
    private static function firstOf(array $at): ?string
    {
        return [] === $at ? null : Vec\sort(Vec\values($at))[0];
    }

    /** @return list<array{id: string, name: string}> */
    private static function sections(ServingTable ...$tables): array
    {
        $sections = [];

        foreach ($tables as $table) {
            if (null !== $table->section) {
                $sections[$table->section->getId()->toRfc4122()] = ['id' => $table->section->getId()->toRfc4122(), 'name' => $table->section->getName()];
            }
        }

        return Vec\values($sections);
    }

    public static function heldUntil(DateTimeImmutable $now): DateTimeImmutable
    {
        return $now->modify('+' . self::HOLD_SECONDS . ' seconds');
    }
}
