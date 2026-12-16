<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Controller;

use App\Domain\Organisation\Assistant\AssistantSwitch;
use App\Domain\Organisation\Members\OwnerCheck;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\OrganisationRepository;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/** Settings › Data and control › Assistant (sc-3991), on every plan: any member reads whether it is on, as the areas hide the assistant by it; only an Owner changes it, `owner_required` to an Admin or a Member. */
#[InOrganisation(null)]
final readonly class AssistantSwitchController
{
    public function __construct(
        private Security $security,
        private OrganisationRepository $organisationRepository,
        private AssistantSwitch $assistantSwitch,
        private OwnerCheck $ownerCheck,
    ) {
    }

    #[Route('/api/orgs/{organisationId}/assistant', name: 'orgs_assistant', methods: ['GET'])]
    public function show(string $organisationId): JsonResponse
    {
        return new JsonResponse($this->page($this->organisation($organisationId)));
    }

    #[Route('/api/orgs/{organisationId}/assistant', name: 'orgs_assistant_set', methods: ['PUT'])]
    public function set(Request $request, string $organisationId): JsonResponse
    {
        $organisation = $this->organisation($organisationId);
        $body = Input::body($request, Type\shape(['on' => Type\bool()]));
        $this->assistantSwitch->turn($organisation, $this->user(), $body['on']);

        return new JsonResponse($this->page($organisation));
    }

    /** @return array{on: bool, ownerChanges: bool, notOfferedIn: ?string} the saved switch, kept whatever the country (sc-159250), and the country when it is not served */
    private function page(Organisation $organisation): array
    {
        return [
            'on' => $organisation->isAssistantOn(),
            'ownerChanges' => $this->ownerCheck->holds($organisation, $this->user()),
            'notOfferedIn' => $this->assistantSwitch->notOfferedIn($organisation->getId()),
        ];
    }

    private function organisation(string $id): Organisation
    {
        return $this->organisationRepository->find($id) ?? throw ApiException::notFound('access.not_found');
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
    }
}
