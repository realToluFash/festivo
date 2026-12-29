<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Controller;

use App\Domain\RunOfShow\Earlier\EarlierSchedules;
use App\Domain\RunOfShow\Earlier\ScheduleStarter;
use App\Domain\RunOfShow\Http\EarlierSchedulesSerialiser;
use App\Domain\RunOfShow\Http\ScheduleSerialiser;
use App\Domain\RunOfShow\Model\ChosenItem;
use App\Entity\Event;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\EventRepository;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** Start from an earlier schedule (sc-206154). Reading across events stays inside the event's organisation, and only over events whose schedule the caller can read. */
final readonly class EarlierSchedulesController
{
    public function __construct(
        private Security $security,
        private EventRepository $eventRepository,
        private EarlierSchedules $earlierSchedules,
        private ScheduleStarter $scheduleStarter,
        private EarlierSchedulesSerialiser $earlierSchedulesSerialiser,
        private ScheduleSerialiser $scheduleSerialiser,
    ) {
    }

    #[Route('/api/events/{eventId}/schedule/sources', name: 'schedule_sources_list', methods: ['GET'])]
    #[InEvent(Permission::RunOfShowManage)]
    public function sources(string $eventId): JsonResponse
    {
        $event = $this->event($eventId);

        return new JsonResponse($this->earlierSchedulesSerialiser->list($event, $this->earlierSchedules->before($event, $this->user())));
    }

    /** Its items as they would come across; 404 for one the caller cannot read. */
    #[Route('/api/events/{eventId}/schedule/sources/{sourceId}', name: 'schedule_sources_show', methods: ['GET'])]
    #[InEvent(Permission::RunOfShowManage)]
    public function source(string $eventId, string $sourceId): JsonResponse
    {
        $event = $this->event($eventId);
        $source = $this->earlierSchedules->find($event, $this->user(), $sourceId);

        return new JsonResponse($this->earlierSchedulesSerialiser->preview($this->earlierSchedules->preview($source, $event), $event));
    }

    /** `seal` is the preview's own, and `asItRan` takes the item's `ranMinutes` as its length. 409 `schedule_has_items` once the schedule has one, 409 `schedule_source_changed` with a fresh `preview`, and 422 for no items or one that cannot come across; each adds nothing. */
    #[Route('/api/events/{eventId}/schedule/sources/{sourceId}/start', name: 'schedule_sources_start', methods: ['POST'])]
    #[InEvent(Permission::RunOfShowManage)]
    public function start(Request $request, string $eventId, string $sourceId): JsonResponse
    {
        $event = $this->event($eventId);
        $body = Input::body($request, Type\shape([
            'seal' => Type\string(),
            'items' => Type\vec(Type\shape(['id' => Type\string(), 'asItRan' => Type\bool()])),
        ]));
        $chosen = Vec\map($body['items'], static fn (array $one): ChosenItem => new ChosenItem($one['id'], $one['asItRan']));
        $added = $this->scheduleStarter->start($event, $sourceId, $body['seal'], $chosen, $this->user());

        return new JsonResponse(['schedule' => $this->scheduleSerialiser->schedule($event), 'added' => $added], Response::HTTP_CREATED);
    }

    private function event(string $id): Event
    {
        return $this->eventRepository->find($id) ?? throw ApiException::notFound('access.not_found');
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
    }
}
