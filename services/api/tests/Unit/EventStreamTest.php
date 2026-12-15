<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\AI\Stream\EventStream;
use App\Tests\Double\Assistant\ClosingConnection;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Dict;
use Psl\Regex;
use Psl\Vec;

final class EventStreamTest extends TestCase
{
    #[Test]
    public function aGuestIsNamedOnceAndOnlyWhenItsReferenceIsWhole(): void
    {
        $stream = new EventStream(new ClosingConnection(), static fn (string $written): array => Dict\from_keys(
            Vec\map(Regex\every_match($written, '/g\d+/') ?? [], static fn (array $match): string => $match[0]),
            static fn (string $reference): array => ['guestId' => 'id-' . $reference, 'name' => 'Guest ' . $reference],
        ));

        $sent = $this->sent(static function () use ($stream): void {
            $stream->write('Ask g1');
            $stream->write('2 and ');
            $stream->write('g12 again.');
        });

        self::assertSame(
            "event: text\ndata: {\"text\":\"Ask g1\",\"references\":{}}\n\n"
            . "event: text\ndata: {\"text\":\"2 and \",\"references\":{\"g12\":{\"guestId\":\"id-g12\",\"name\":\"Guest g12\"}}}\n\n"
            . "event: text\ndata: {\"text\":\"g12 again.\",\"references\":{}}\n\n",
            $sent,
        );
        self::assertSame('Ask g12 and g12 again.', $stream->written());
    }

    private function sent(callable $writes): string
    {
        $sent = '';
        \ob_start(static function (string $chunk) use (&$sent): string {
            $sent .= $chunk;

            return '';
        });

        try {
            $writes();
        } finally {
            \ob_end_clean();
        }

        return $sent;
    }
}
