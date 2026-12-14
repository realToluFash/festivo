<?php

declare(strict_types=1);

namespace App\AI\Controller;

use App\AI\InteractionRecorder;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\ProposalOutcome;
use App\Http\Access\Policy\Authenticated;
use App\Http\Exception\ApiException;
use App\Http\Exception\ShapeRefusal;
use App\Http\Input;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/** What became of a delivered proposal, recorded against the turn that delivered it, by the person it was delivered to; it never charges or refunds anything (sc-3989). */
final readonly class ProposalOutcomeController
{
    public function __construct(
        private InteractionRecorder $interactionRecorder,
        private Security $security,
    ) {
    }

    /** 204 once recorded, replacing any earlier outcome; anyone else's turn, or one that delivered no proposal, is the 404 of an unknown id. */
    #[Route('/api/assistant/interactions/{interactionId}/outcome', name: 'assistant_proposal_outcome', methods: ['PUT'])]
    #[Authenticated]
    public function record(Request $request, string $interactionId): Response
    {
        $body = Input::body($request, Type\shape(['outcome' => Type\string()]));
        $outcome = ProposalOutcome::tryFrom($body['outcome']) ?? throw new ShapeRefusal('outcome');

        if (!Uuid::isValid($interactionId) || !$this->interactionRecorder->resolve($this->user(), Uuid::fromString($interactionId), $outcome)) {
            throw ApiException::notFound('access.not_found');
        }

        return new Response(status: Response::HTTP_NO_CONTENT);
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
    }
}
