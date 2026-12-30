<?php

declare(strict_types=1);

namespace App\AI\Tool;

use Symfony\Component\Uid\Uuid;

/** A route that makes the thing a propose call proposed accepts only that tool's call, made for the thing the route names in the argument of the same name (sc-170796). */
final readonly class ProposedFor
{
    public function __construct(
        public string $tool,
        public string $argument,
        public ?Uuid $id,
    ) {
    }

    /** @param ?array<string, mixed> $arguments none once they were erased (sc-127459), when the call can no longer say what it was for */
    public function madeFor(string $tool, ?array $arguments): bool
    {
        $named = $arguments[$this->argument] ?? null;

        return $tool === $this->tool && null !== $this->id && \is_string($named) && Uuid::isValid($named) && $this->id->equals(Uuid::fromString($named));
    }
}
