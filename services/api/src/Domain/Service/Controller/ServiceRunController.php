<?php

declare(strict_types=1);

namespace App\Domain\Service\Controller;

use App\Domain\Service\HowItsGoing;
use App\Domain\Service\Model\FireScope;
use App\Domain\Service\ServiceRoom;
use App\Domain\Service\ServiceRunner;
use App\Entity\Event;
use App\Entity\MenuCourse;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Access\InThisEvent;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\EventRepository;
use App\Repository\MenuCourseRepository;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Service's room and the floor lead's controls (sc-4009). Each control answers the room as it now is; none is a queued tap, since a fire that has not reached the kitchen must not look sent. */
final readonly class ServiceRunController
{
    public function __construct(
        private Security $security,
        private MembershipDirectoryInterface $membershipDirectory,
        private EventRepository $eventRepository,
        private MenuCourseRepository $menuCourseRepository,
        private ServiceRoom $serviceRoom,
        private ServiceRunner $serviceRunner,
        private TranslatorInterface $translator,
        private HowItsGoing $howItsGoing,
    ) {
    }

    /** The cues and the thresholds are the floor lead's, so they are left out for anyone without service.manage. */
    #[Route('/api/events/{eventId}/service', name: 'service_room', methods: ['GET'])]
    #[InEvent(Permission::ServiceWork)]
    public function room(string $eventId): JsonResponse
    {
        return $this->answered($this->event($eventId));
    }

    /** How it's going (sc-34107): the floor lead's figures, worked out here and never counted on a device. */
    #[Route('/api/events/{eventId}/service/how-its-going', name: 'service_how_its_going', methods: ['GET'])]
    #[InEvent(Permission::ServiceManage)]
    public function howItsGoing(string $eventId): JsonResponse
    {
        return new JsonResponse($this->howItsGoing->of($this->event($eventId)));
    }

    #[Route('/api/events/{eventId}/service/start', name: 'service_run_start', methods: ['POST'])]
    #[InEvent(Permission::ServiceManage)]
    public function start(string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $this->serviceRunner->start($event, $this->user());

        return $this->answered($event);
    }

    /** `section` fires a section's tables, `tables` the tables chosen by key, and neither all of them. */
    #[Route('/api/events/{eventId}/service/fires', name: 'service_run_fire', methods: ['POST'])]
    #[InEvent(Permission::ServiceManage)]
    public function fire(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $body = Input::body($request, Type\shape([
            'course' => Type\string(),
            'section' => Type\optional(Type\nullable(Type\string())),
            'tables' => Type\optional(Type\nullable(Type\vec(Type\string()))),
        ]));
        $course = Uuid::isValid($body['course']) ? $this->menuCourseRepository->findOneInEvent($event->getId(), Uuid::fromString($body['course'])) : null;

        if (null === $course) {
            throw ApiException::validation([['propertyPath' => 'course', 'message' => $this->translator->trans('service.fire_course_unknown'), 'code' => ErrorCode::ValidationFailed->value]]);
        }

        $result = $this->serviceRunner->fire($course, new FireScope($body['section'] ?? null, $body['tables'] ?? null), $this->user());

        return new JsonResponse(['result' => $result, 'room' => $this->roomFor($event)]);
    }

    #[Route('/api/events/{eventId}/service/next-course', name: 'service_run_next', methods: ['POST'])]
    #[InEvent(Permission::ServiceManage)]
    public function nextCourse(string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $this->serviceRunner->nextCourse($event, $this->user());

        return $this->answered($event);
    }

    #[Route('/api/events/{eventId}/service/end', name: 'service_run_end', methods: ['POST'])]
    #[InEvent(Permission::ServiceManage)]
    public function end(string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $this->serviceRunner->end($event, $this->user());

        return $this->answered($event);
    }

    #[Route('/api/events/{eventId}/service/courses/{courseId}/suggest-at', name: 'service_run_suggest_at', methods: ['PUT'])]
    #[InEvent(Permission::ServiceManage)]
    public function suggestAt(Request $request, #[InThisEvent('courseId')] MenuCourse $course): JsonResponse
    {
        $body = Input::body($request, Type\shape(['percent' => Type\int()]));
        $this->serviceRunner->suggestAt($course, $body['percent'], $this->user());

        return $this->answered($course->getEvent());
    }

    #[Route('/api/events/{eventId}/service/courses/{courseId}/not-yet', name: 'service_run_not_yet', methods: ['POST'])]
    #[InEvent(Permission::ServiceManage)]
    public function notYet(#[InThisEvent('courseId')] MenuCourse $course): JsonResponse
    {
        $this->serviceRunner->notYet($course, $this->user());

        return $this->answered($course->getEvent());
    }

    #[Route('/api/events/{eventId}/service/courses/{courseId}/not-now', name: 'service_run_not_now', methods: ['POST'])]
    #[InEvent(Permission::ServiceManage)]
    public function notNow(#[InThisEvent('courseId')] MenuCourse $course): JsonResponse
    {
        $this->serviceRunner->notNow($course, $this->user());

        return $this->answered($course->getEvent());
    }

    private function answered(Event $event): JsonResponse
    {
        return new JsonResponse(['room' => $this->roomFor($event)]);
    }

    /** @return array<string, mixed> */
    private function roomFor(Event $event): array
    {
        $room = $this->serviceRoom->of($event);
        $grants = $this->membershipDirectory->grantsOnEvent($this->user(), $event->getOrganisation()->getId(), $event->getId());

        if (null !== $grants && $grants->holds(Permission::ServiceManage)) {
            return $room;
        }

        return [...$room, 'suggestion' => null, 'prompt' => null];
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
