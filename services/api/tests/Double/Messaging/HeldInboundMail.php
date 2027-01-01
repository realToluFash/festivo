<?php

declare(strict_types=1);

namespace App\Tests\Double\Messaging;

use App\Domain\Messaging\Exception\MailProviderUnavailable;
use App\Domain\Messaging\Interfaces\InboundMailStoreInterface;
use DateTimeImmutable;
use Psl\Dict;
use Psl\Iter;
use RuntimeException;

/** The bucket SES writes guests' replies to, in memory. */
final class HeldInboundMail implements InboundMailStoreInterface
{
    /** @var array<string, array{raw: string, received: DateTimeImmutable}> */
    public array $held = [];

    public bool $reads = true;

    public bool $deletes = true;

    public function read(string $key)
    {
        if (!$this->reads) {
            throw new MailProviderUnavailable('Not now.');
        }

        if (!isset($this->held[$key])) {
            return null;
        }

        $raw = \fopen('php://memory', 'r+') ?: throw new RuntimeException('No memory stream.');
        \fwrite($raw, $this->held[$key]['raw']);
        \rewind($raw);

        return $raw;
    }

    public function delete(string $key): void
    {
        if (!$this->deletes) {
            throw new MailProviderUnavailable('Not now.');
        }

        unset($this->held[$key]);
    }

    public function deleteReceivedBefore(DateTimeImmutable $moment): int
    {
        if (!$this->deletes) {
            throw new MailProviderUnavailable('Not now.');
        }

        $before = Iter\count($this->held);
        $this->held = Dict\filter($this->held, static fn (array $mail): bool => $mail['received'] >= $moment);

        return $before - Iter\count($this->held);
    }
}
