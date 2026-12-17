<?php

declare(strict_types=1);

namespace App\AI\Tool;

use App\AI\Reference\ReferenceBook;
use App\Enum\AssistantContext;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\ToolAccess;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Exception\ApiException;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Throwable;

final readonly class ToolRunner
{
    public function __construct(
        private ToolRegistry $toolRegistry,
        private MembershipDirectoryInterface $membershipDirectory,
        private EntityManagerInterface $entityManager,
        private ReadOnlyGuard $readOnlyGuard,
        private ProposalChecker $proposalChecker,
    ) {
    }

    /**
     * The one gate the list, the chat's offer and the call all pass through (sc-77).
     *
     * @return array<string, Tool> by name
     */
    public function available(ToolScope $scope, AssistantContext $context): array
    {
        $allowed = $this->allowed($scope);

        return Dict\filter($this->toolRegistry->all(), static fn (Tool $tool): bool => $tool->isIn($context) && Iter\contains($allowed, $tool->declaration->permission) && $tool->isOffered($scope));
    }

    /**
     * A tool the person may not use, or that the turn's context does not hold, is refused exactly as one that does not exist, so the refusal says nothing about what lies behind a permission or in another context. No tool may save a change, and a propose tool's answer is checked before it leaves (sc-3985).
     *
     * @param array<string, mixed> $args
     * @param string               $locale     the reasons a part is left out are worded in
     * @param ?ReferenceBook       $references the conversation's, for a tool that reads the guests the model names
     *
     * @return array<string, mixed>
     */
    public function run(ToolScope $scope, AssistantContext $context, string $name, array $args, string $locale, ?ReferenceBook $references = null): array
    {
        $tool = $this->available($scope, $context)[$name] ?? throw new ApiException(ErrorCode::BadRequest, 'assistant.tool_unknown', parameters: ['{tool}' => $name]);
        $connection = $this->entityManager->getConnection();
        $connection->beginTransaction();

        try {
            $scope = $scope->running($tool->declaration->permission);
            $result = $this->readOnlyGuard->reading(function () use ($tool, $scope, $args, $locale, $references): array {
                $answer = $tool->call($scope, $args, $references);
                $this->entityManager->flush();

                return match ($tool->declaration->access) {
                    ToolAccess::Read => Type\dict(Type\string(), Type\mixed())->coerce($answer),
                    ToolAccess::Propose => $this->proposalChecker->check($scope, $tool->declaration, Type\instance_of(Proposal::class)->coerce($answer), $locale),
                };
            });
            $connection->commit();

            return $result;
        } catch (Throwable $e) {
            $connection->rollBack();
            $this->entityManager->clear();

            throw $e;
        }
    }

    /**
     * @return list<Permission>
     */
    private function allowed(ToolScope $scope): array
    {
        if (null !== $scope->eventId) {
            $grants = $this->membershipDirectory->grantsOnEvent($scope->user, $scope->organisationId, $scope->eventId);

            return null === $grants ? [] : Vec\filter(Permission::cases(), $grants->allows(...));
        }

        $eventScope = $this->membershipDirectory->eventScopeIn($scope->user, $scope->organisationId);

        return null === $eventScope ? [] : [...Vec\filter(Permission::cases(), $eventScope->organisation->allows(...)), ...$eventScope->onAnEvent()];
    }
}
