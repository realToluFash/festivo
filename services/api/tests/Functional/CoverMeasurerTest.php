<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Event\Cover\CoverMeasurer;
use App\Entity\Event;
use App\Entity\EventCover;
use App\Entity\Organisation;
use App\Enum\EventType;
use App\Tests\FunctionalTestCase;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\Test;
use Psl\Type;

final class CoverMeasurerTest extends FunctionalTestCase
{
    /** @var resource takes a connection and never answers it */
    private $store;

    private mixed $endpoint;

    protected function setUp(): void
    {
        $this->endpoint = $_ENV['STORAGE_ENDPOINT'] ?? null;
        $store = \stream_socket_server('tcp://127.0.0.1:0');
        self::assertIsResource($store);
        $this->store = $store;
        $_ENV['STORAGE_ENDPOINT'] = 'http://' . Type\string()->coerce(\stream_socket_get_name($store, false));
        parent::setUp();
    }

    protected function tearDown(): void
    {
        parent::tearDown();
        \fclose($this->store);

        if (null === $this->endpoint) {
            unset($_ENV['STORAGE_ENDPOINT']);
        } else {
            $_ENV['STORAGE_ENDPOINT'] = $this->endpoint;
        }
    }

    #[Test]
    public function aStoreThatHangsHoldsTheReadForSecondsAndLeavesTheCoverUnmeasured(): void
    {
        $event = new Event(new Organisation('Ìrè Events', 'NG', 'NGN', 'Africa/Lagos', 'hello@ire.events', 'en'), 'Owambe', EventType::Wedding, new DateTimeImmutable('2026-11-14 16:00'), new DateTimeImmutable('2026-11-14 23:00'), 'NGN');
        $cover = new EventCover($event, 'covers/hangs', 50, null);
        $began = \microtime(true);

        self::service(CoverMeasurer::class)->measure($cover);

        $waited = \microtime(true) - $began;
        self::assertNull($cover->getWidth());
        self::assertGreaterThan(1, $waited);
        self::assertLessThan(5, $waited);
    }
}
