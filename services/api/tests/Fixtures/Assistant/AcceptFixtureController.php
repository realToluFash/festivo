<?php

declare(strict_types=1);

namespace App\Tests\Fixtures\Assistant;

use App\Audit\Auditor;
use App\Domain\Event\EventEditor;
use App\Entity\Event;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\Permission;
use App\Http\Access\Policy\InEvent;
use App\Http\Input;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Attribute\AsController;
use Symfony\Component\Routing\Attribute\Route;

/** A change only the suite has, which a proposal is accepted into as a person makes it by hand (sc-3985). */
#[AsController]
final readonly class AcceptFixtureController
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private Security $security,
    ) {
    }

    #[Route('/api/_assistant/events/{eventId}/name', name: 'assistant_fixture_rename', methods: ['PUT'])]
    #[InEvent(Permission::EventsManage)]
    public function rename(Request $request, string $eventId): JsonResponse
    {
        $name = Input::body($request, Type\shape(['name' => Type\string()]))['name'];
        $by = Type\instance_of(User::class)->coerce($this->security->getUser());
        $event = $this->entityManager->find(Event::class, $eventId) ?? throw new LogicException('The access layer found the event.');
        $before = $event->getName();
        $event->setName($name);
        $this->auditor->record(EventEditor::UPDATED, 'Event', $event->getId(), Actor::User, $by->getId(), $by->getName(), ['name' => [$before, $name]]);
        $this->entityManager->flush();

        return new JsonResponse(['success' => true]);
    }
}
