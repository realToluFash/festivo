<?php

declare(strict_types=1);

namespace App\Tests\Double\Messaging;

use Psl\Iter;
use Psl\Vec;
use RuntimeException;
use Symfony\Component\Mercure\HubInterface;
use Symfony\Component\Mercure\Jwt\TokenFactoryInterface;
use Symfony\Component\Mercure\ProtocolVersion;
use Symfony\Component\Mercure\Update;
use Throwable;

/** The suite never reaches the hub container; this keeps what would have been published. */
final class RecordingHub implements HubInterface
{
    /** @var list<Update> */
    public array $published = [];

    public int $failuresLeft = 0;

    /** Thrown on every publish while set: a failure RealtimePublisher does not catch. */
    public ?Throwable $breaksWith = null;

    public function getUrl(): string
    {
        return 'http://mercure.test/.well-known/mercure';
    }

    public function getPublicUrl(): string
    {
        return $this->getUrl();
    }

    public function getFactory(): ?TokenFactoryInterface
    {
        return null;
    }

    public function publish(Update $update): string
    {
        if (null !== $this->breaksWith) {
            throw $this->breaksWith;
        }

        if ($this->failuresLeft > 0) {
            --$this->failuresLeft;

            throw new RuntimeException('the hub is down');
        }

        $this->published[] = $update;

        return 'urn:uuid:' . Iter\count($this->published);
    }

    public function lastOn(string $topic): ?Update
    {
        return Iter\last(Vec\filter($this->published, static fn (Update $update): bool => Iter\contains($update->getTopics(), $topic)));
    }

    public function getProtocolVersion(): ProtocolVersion
    {
        return ProtocolVersion::Legacy;
    }

    public function getCookieName(): string
    {
        return 'mercureAuthorization';
    }
}
