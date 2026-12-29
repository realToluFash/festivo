<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Storage\ObjectStore;
use AsyncAws\Core\Configuration;
use AsyncAws\Core\Credentials\NullProvider;
use AsyncAws\S3\S3Client;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Str;
use Psl\Vec;
use Symfony\Component\HttpClient\Exception\TransportException;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Contracts\HttpClient\Exception\TransportExceptionInterface;

/** A store that drops its connection part way, as LocalStack does to a read left waiting (sc-209171). */
final class FetchKeptTest extends TestCase
{
    /** @var list<array{range: ?string, ifMatch: ?string}> */
    private array $asked = [];

    #[Test]
    public function aConnectionDroppedPartWayIsTakenUpFromTheByteItReached(): void
    {
        $file = $this->store([self::dropped('first '), self::dropped('second '), self::whole('last')])->fetchKept('a.zip');

        self::assertSame('first second last', \stream_get_contents($file));
        self::assertSame([
            ['range' => null, 'ifMatch' => null],
            ['range' => 'bytes=6-', 'ifMatch' => '"v1"'],
            ['range' => 'bytes=13-', 'ifMatch' => '"v1"'],
        ], $this->asked);
    }

    #[Test]
    public function aStoreThatNeverGivesTheRestIsAnErrorAndNotAShortFile(): void
    {
        $store = $this->store([self::dropped('first '), self::dropped(), self::dropped(), self::dropped(), self::whole('too late')]);

        try {
            $store->fetchKept('a.zip');
            self::fail('a short file was given as whole');
        } catch (TransportExceptionInterface) {
            self::assertCount(4, $this->asked);
        }
    }

    private static function whole(string $body): MockResponse
    {
        return new MockResponse($body, ['response_headers' => ['ETag' => '"v1"']]);
    }

    private static function dropped(string ...$before): MockResponse
    {
        return new MockResponse([...Vec\values($before), new TransportException('End of response with 9 bytes missing')], ['response_headers' => ['ETag' => '"v1"']]);
    }

    /** @param list<MockResponse> $answers */
    private function store(array $answers): ObjectStore
    {
        $http = new MockHttpClient(function (string $method, string $url, array $options) use (&$answers): MockResponse {
            $headers = $options['normalized_headers'];
            $this->asked[] = ['range' => self::header($headers, 'range'), 'ifMatch' => self::header($headers, 'if-match')];

            return \array_shift($answers) ?? self::fail('asked once too often');
        });

        return new ObjectStore(new S3Client(Configuration::create(['region' => 'eu-west-2']), new NullProvider(), $http), 'private', 'public', '');
    }

    /** @param array<string, list<string>> $headers */
    private static function header(array $headers, string $name): ?string
    {
        $line = $headers[$name][0] ?? null;

        return null === $line ? null : Str\after($line, ': ');
    }
}
