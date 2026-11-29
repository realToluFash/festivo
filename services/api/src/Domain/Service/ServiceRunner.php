<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Audit\Auditor;
use App\Domain\Service\Model\FireScope;
use App\Domain\Service\Model\ServingTable;
use App\Entity\Event;
use App\Entity\MenuCourse;
use App\Entity\ServiceCue;
use App\Entity\ServiceRun;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\EventPhase;
use App\Enum\RealtimeTopic;
use App\Enum\ServicePhase;
use App\Http\Exception\ApiException;
use App\Realtime\RealtimePublisher;
use App\Repository\MenuCourseRepository;
use App\Repository\ServiceCueRepository;
use App\Repository\ServiceFiringRepository;
use App\Repository\ServiceRunRepository;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

/** The floor lead's controls (sc-4009): Start service, Fire, Next course, End service, each course's threshold, and the answers to the two cues. Firing is always a person's; nothing here fires by itself. */
final readonly class ServiceRunner
{
    public const array SUGGEST_AT = [50, 60, 70, 80, 90, 100];

    public function __construct(
        private ServiceWrites $serviceWrites,
        private ServiceRunRepository $serviceRunRepository,
        private MenuCourseRepository $menuCourseRepository,
        private ServiceFiringRepository $serviceFiringRepository,
        private ServiceCueRepository $serviceCueRepository,
        private ServingTables $servingTables,
        private OrderMaker $orderMaker,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private RealtimePublisher $realtimePublisher,
        private TranslatorInterface $translator,
    ) {
    }

    /** Pressed again, it changes nothing. */
    public function start(Event $event, User $by): void
    {
        $this->serviceWrites->write($event, [], function (DateTimeImmutable $now) use ($event, $by): void {
            $run = $this->serviceRunRepository->findOneOf($event);

            if (null !== $run) {
                $this->requireNotEnded($event, $run, $now);

                return;
            }

            if (!Iter\contains([EventPhase::HappeningNow, EventPhase::Paused], EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now))) {
                throw new ApiException(ErrorCode::EventNotHappening, 'service.event_not_happening');
            }

            $first = $this->menuCourseRepository->findOnEvent($event)[0] ?? throw new ApiException(ErrorCode::ServiceNoMenu, 'service.no_menu');
            $this->entityManager->persist(new ServiceRun($event, $first, $now, $by));
            $this->audited('service.started', $event, $by, ['course' => [null, $first->getName()]]);
            $this->phase($event, ServicePhase::On, $now);
        });
    }

    /** @return array{fired: list<string>, already: list<string>, refused: list<array{table: string, reason: string}>, movedTo: ?string} the tables by key */
    public function fire(MenuCourse $course, FireScope $scope, User $by): array
    {
        $event = $course->getEvent();

        return $this->serviceWrites->write($event, [], function (DateTimeImmutable $now) use ($event, $course, $scope, $by): array {
            $run = $this->runOn($event, $now);
            $tables = $this->tablesIn($event, $scope);
            $result = ['fired' => [], 'already' => [], 'refused' => [], 'movedTo' => null];

            foreach ($tables as $table) {
                if (null !== $this->serviceFiringRepository->findOneAt($course, $table->key)) {
                    $result['already'][] = $table->key;
                } elseif ([] === $table->guests) {
                    $result['refused'][] = ['table' => $table->key, 'reason' => 'noOneSeated'];
                } else {
                    $this->orderMaker->fire($course, $table, $now, $by);
                    $result['fired'][] = $table->key;
                }
            }

            if ([] !== $result['fired'] && $this->isAfter($event, $course, $run->getCourse())) {
                $run->setCourse($course, $now);
                $result['movedTo'] = $course->getId()->toRfc4122();
            }

            if ([] !== $result['fired']) {
                $this->entityManager->flush();
                $this->audited('service.fired', $event, $by, ['course' => [null, $course->getName()], 'tables' => [null, $result['fired']]]);
            }

            return $result;
        });
    }

    public function nextCourse(Event $event, User $by): void
    {
        $this->serviceWrites->write($event, [], function (DateTimeImmutable $now) use ($event, $by): void {
            $run = $this->runOn($event, $now);
            $courses = $this->menuCourseRepository->findOnEvent($event);
            $current = $run->getCourse();
            $index = ServiceRoom::indexOf($courses, $current);
            $next = null === $index ? null : $courses[$index + 1] ?? null;

            if (null === $next) {
                throw new ApiException(ErrorCode::ServiceLastCourse, 'service.last_course');
            }

            $run->setCourse($next, $now);
            $this->audited('service.next_course', $event, $by, ['course' => [$current?->getName(), $next->getName()]]);
        });
    }

    /** Orders already made stay workable; ended again, it changes nothing. */
    public function end(Event $event, User $by): void
    {
        $this->serviceWrites->write($event, [], function (DateTimeImmutable $now) use ($event, $by): void {
            $run = $this->serviceRunRepository->findOneOf($event) ?? throw new ApiException(ErrorCode::ServiceNotStarted, 'service.not_started');

            if (ServicePhase::Ended === ServicePhases::ofRun($event, $run, $now)) {
                return;
            }

            $run->setEnded($now, $by);
            $this->audited('service.ended', $event, $by, []);
            $this->phase($event, ServicePhase::Ended, $now);
        });
    }

    public function suggestAt(MenuCourse $course, int $percent, User $by): void
    {
        if (!Iter\contains(self::SUGGEST_AT, $percent)) {
            throw ApiException::validation([['propertyPath' => 'percent', 'message' => $this->translator->trans('service.suggest_at_invalid'), 'code' => ErrorCode::ValidationFailed->value]]);
        }

        $event = $course->getEvent();
        $this->serviceWrites->write($event, [$course], function () use ($event, $course, $percent, $by): void {
            if ($this->serviceFiringRepository->anyOf($course)) {
                throw new ApiException(ErrorCode::CourseFired, 'service.course_fired');
            }

            $was = $course->getSuggestAt();

            if ($was !== $percent) {
                $course->setSuggestAt($percent);
                $this->audited('service.suggest_at', $event, $by, ['course' => [null, $course->getName()], 'suggestAt' => [$was, $percent]]);
            }
        });
    }

    /** The suggestion to fire this course stays hidden for 5 minutes. */
    public function notYet(MenuCourse $course, User $by): void
    {
        $event = $course->getEvent();
        $this->serviceWrites->write($event, [], function (DateTimeImmutable $now) use ($event, $course, $by): void {
            $this->runOn($event, $now);
            $this->cueOf($course)->setHeldUntil(ServiceRoom::heldUntil($now));
            $this->audited('service.not_yet', $event, $by, ['course' => [null, $course->getName()]]);
        });
    }

    /** The run of show's prompt to fire this course goes for good, and its suggestion for 5 minutes. */
    public function notNow(MenuCourse $course, User $by): void
    {
        $event = $course->getEvent();
        $this->serviceWrites->write($event, [], function (DateTimeImmutable $now) use ($event, $course, $by): void {
            $this->runOn($event, $now);
            $cue = $this->cueOf($course);
            $cue->setPromptDismissedAt($now);
            $cue->setHeldUntil(ServiceRoom::heldUntil($now));
            $this->audited('service.not_now', $event, $by, ['course' => [null, $course->getName()]]);
        });
    }

    /** @return list<ServingTable> */
    private function tablesIn(Event $event, FireScope $scope): array
    {
        $tables = $this->servingTables->of($event);

        if (null !== $scope->section) {
            $inSection = Vec\filter($tables, static fn (ServingTable $table): bool => $table->section?->getId()->toRfc4122() === $scope->section);

            return [] !== $inSection ? $inSection : throw $this->invalid('section', 'service.fire_section_unknown');
        }

        if (null === $scope->tables) {
            return $tables;
        }

        if ([] === $scope->tables) {
            throw $this->invalid('tables', 'service.fire_nothing');
        }

        return Vec\map(Vec\unique($scope->tables), fn (string $key): ServingTable => Iter\search($tables, static fn (ServingTable $table): bool => $table->key === $key) ?? throw $this->invalid('tables', 'service.fire_table_unknown'));
    }

    private function isAfter(Event $event, MenuCourse $course, ?MenuCourse $current): bool
    {
        if (null === $current) {
            return true;
        }

        $courses = $this->menuCourseRepository->findOnEvent($event);

        return (ServiceRoom::indexOf($courses, $course) ?? -1) > (ServiceRoom::indexOf($courses, $current) ?? -1);
    }

    private function runOn(Event $event, DateTimeImmutable $now): ServiceRun
    {
        $run = $this->serviceRunRepository->findOneOf($event) ?? throw new ApiException(ErrorCode::ServiceNotStarted, 'service.not_started');
        $this->requireNotEnded($event, $run, $now);

        return $run;
    }

    private function requireNotEnded(Event $event, ServiceRun $run, DateTimeImmutable $now): void
    {
        if (ServicePhase::Ended === ServicePhases::ofRun($event, $run, $now)) {
            throw new ApiException(ErrorCode::ServiceEnded, 'service.ended');
        }
    }

    private function cueOf(MenuCourse $course): ServiceCue
    {
        $cue = $this->serviceCueRepository->findOneOf($course);

        if (null === $cue) {
            $cue = new ServiceCue($course);
            $this->entityManager->persist($cue);
        }

        return $cue;
    }

    /** @param array<string, array{0: mixed, 1: mixed}> $changes */
    private function audited(string $action, Event $event, User $by, array $changes): void
    {
        $this->auditor->record($action, 'Event', $event->getId(), Actor::User, $by->getId(), $by->getName(), $changes);
    }

    private function phase(Event $event, ServicePhase $phase, DateTimeImmutable $now): void
    {
        $this->realtimePublisher->publish(RealtimeTopic::EventService, $event->getId()->toRfc4122(), ['type' => 'phase', 'phase' => $phase->value, 'at' => $now->format(\DATE_RFC3339_EXTENDED)]);
    }

    private function invalid(string $field, string $message): ApiException
    {
        return ApiException::validation([['propertyPath' => $field, 'message' => $this->translator->trans($message), 'code' => ErrorCode::ValidationFailed->value]]);
    }
}
