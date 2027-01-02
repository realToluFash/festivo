<?php

declare(strict_types=1);

namespace App\Realtime;

use App\Enum\RealtimeTopic;
use Psl\Json;
use Psr\Log\LoggerInterface;
use RuntimeException;
use Symfony\Component\Mercure\HubInterface;
use Symfony\Component\Mercure\Update;
use Symfony\Contracts\HttpClient\Exception\ClientExceptionInterface;
use Throwable;

/** The only way an update reaches the hub, so every topic published is a declared one and only its subscribers get it. */
final readonly class RealtimePublisher
{
    public function __construct(
        private HubInterface $hub,
        private LoggerInterface $logger,
    ) {
    }

    /** @param array<string, mixed> $data a nudge to look again: no failure to send it fails the write that made it (sc-81423) */
    public function publish(RealtimeTopic $topic, string $id, array $data): void
    {
        try {
            $this->publishOrFail($topic, $id, $data);
        } catch (Throwable $e) {
            $context = ['topic' => $topic->for($id), 'exception' => $e::class];

            if ($this->mayPass($e)) {
                $this->logger->warning('The hub refused an update; its subscribers catch up on their next fetch.', $context);
            } else {
                $this->logger->error('The hub cannot take updates from this API: check the publisher key. Subscribers catch up on their next fetch.', $context);
            }
        }
    }

    /**
     * For a caller that retries when the hub refuses, as the bell's delivery does (sc-3980).
     *
     * @param array<string, mixed> $data
     */
    public function publishOrFail(RealtimeTopic $topic, string $id, array $data): void
    {
        $this->hub->publish(new Update($topic->for($id), Json\encode($data), private: true));
    }

    /** A hub that is down or failing comes back by itself. One that answers 4xx, or a token that cannot be signed, stays wrong until somebody changes the configuration. */
    private function mayPass(Throwable $e): bool
    {
        return $e instanceof RuntimeException && !$e->getPrevious() instanceof ClientExceptionInterface;
    }
}
