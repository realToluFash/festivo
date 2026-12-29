<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Storage\ObjectStore;
use App\Tests\FunctionalTestCase;
use PHPUnit\Framework\Attributes\Test;
use Psl\Str;

final class QuietStoreTest extends FunctionalTestCase
{
    /** @var resource */
    private $store;

    private mixed $endpoint;

    protected function setUp(): void
    {
        $this->endpoint = $_ENV['STORAGE_ENDPOINT'] ?? null;
        $store = \proc_open(['php', \dirname(__DIR__) . '/Fixtures/Storage/store-gone-quiet.php'], [1 => ['pipe', 'w']], $pipes);
        self::assertIsResource($store);
        $this->store = $store;
        $_ENV['STORAGE_ENDPOINT'] = 'http://' . Str\trim((string) \fgets($pipes[1] ?? self::fail('The store has no output.')));
        parent::setUp();
    }

    protected function tearDown(): void
    {
        parent::tearDown();
        \proc_terminate($this->store);
        \proc_close($this->store);

        if (null === $this->endpoint) {
            unset($_ENV['STORAGE_ENDPOINT']);
        } else {
            $_ENV['STORAGE_ENDPOINT'] = $this->endpoint;
        }
    }

    #[Test]
    public function aStoreGoneQuietPartWayIsAskedAgainWhileThreeSuchWaitsStillFitTheRequest(): void
    {
        $began = \microtime(true);

        $file = self::service(ObjectStore::class)->fetchKept('a.zip');

        self::assertSame('first last', \stream_get_contents($file));
        self::assertLessThan(15, \microtime(true) - $began);
    }
}
