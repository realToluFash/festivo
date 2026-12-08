<?php

declare(strict_types=1);

namespace App\AI\Tool;

use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\ToolAccess;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Exception\ApiException;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Throwable;

final readonly class ToolRunner
{
    public function __construct(
        private ToolRegistry $toolRegistry,
        private MembershipDirectoryInterface $membershipDirectory,
        private EntityManagerInterface $entityManager,
        private ReadOnlyGuard $readOnlyGuard,
    ) {
    }

    /** @return array<string, Tool> by name */
    public function available(ToolScope $scope): array
    {
        $allowed = $this->allowed($scope);

        return Dict\filter($this->toolRegistry->all(), static fn (Tool $tool): bool => Iter\contains($allowed, $tool->declaration->permission));
    }

    /**
     * A tool the person may not use is refused exactly as one that does not exist, so the refusal says nothing about what lies behind a permission.
     *
     * @param array<string, mixed> $args
     *
     * @return array<string, mixed>
     */
    public function run(ToolScope $scope, string $name, array $args): array
    {
        $tool = $this->available($scope)[$name] ?? throw new ApiException(ErrorCode::BadRequest, 'assistant.tool_unknown', parameters: ['{tool}' => $name]);
        $connection = $this->entityManager->getConnection();
        $connection->beginTransaction();

        try {
            $call = function () use ($tool, $scope, $args): array {
                $result = $tool->call($scope, $args);
                $this->entityManager->flush();

                return $result;
            };
            $result = ToolAccess::Read === $tool->declaration->access ? $this->readOnlyGuard->reading($call) : $call();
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
