<?php

declare(strict_types=1);

namespace App\Domain\Service\Controller;

use App\Domain\Service\QueueBoard;
use App\Domain\Service\ServiceQueues;
use App\Entity\Event;
use App\Entity\SeatingSection;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Http\Access\InThisEvent;
use App\Http\Access\Policy\InEvent;
use App\Http\EntityTag;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\EventRepository;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/** Each section's queue (sc-36033): the floor lead's to read and change. Not a queued tap: a reorder replayed later puts tables in an order nobody chose. */
final readonly class ServiceQueueController
{
    public function __construct(
        private Security $security,
        private EventRepository $eventRepository,
        private QueueBoard $queueBoard,
        private ServiceQueues $serviceQueues,
    ) {
    }

    #[Route('/api/events/{eventId}/service/queues', name: 'service_queues', methods: ['GET'])]
    #[InEvent(Permission::ServiceManage)]
    public function board(string $eventId): JsonResponse
    {
        return new JsonResponse($this->queueBoard->of($this->event($eventId)));
    }

    /** `move` is forward, up or down; one that can no longer move its table changes nothing and answers the queue. */
    #[Route('/api/events/{eventId}/service/queues/{sectionId}/moves', name: 'service_queue_move', methods: ['POST'])]
    #[InEvent(Permission::ServiceManage)]
    public function move(Request $request, string $eventId, #[InThisEvent('sectionId')] SeatingSection $section): JsonResponse
    {
        $body = Input::body($request, Type\shape([
            'table' => Type\non_empty_string(),
            'move' => Type\union(Type\literal_scalar('forward'), Type\literal_scalar('up'), Type\literal_scalar('down')),
        ]));

        return $this->answered($this->serviceQueues->move($section, $body['table'], $body['move'], $this->user()));
    }

    #[Route('/api/events/{eventId}/service/queues/{sectionId}', name: 'service_queue_replace', methods: ['PUT'])]
    #[InEvent(Permission::ServiceManage)]
    public function rebuild(Request $request, string $eventId, #[InThisEvent('sectionId')] SeatingSection $section): JsonResponse
    {
        $body = Input::body($request, Type\shape(['places' => Type\vec(Type\non_empty_string())]));

        return $this->answered($this->serviceQueues->rebuild($section, $body['places'], $request->headers->get('If-Match'), $this->user()));
    }

    private function answered(array $queue): JsonResponse
    {
        return new JsonResponse($queue, 200, ['ETag' => EntityTag::of(Type\int()->coerce($queue['version'] ?? 0))]);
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
