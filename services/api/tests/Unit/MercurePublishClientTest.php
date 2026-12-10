<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Type;
use Symfony\Component\Yaml\Yaml;

/**
 * Every test publishes to RecordingHub, so the real hub's client is held here instead (sc-4023).
 */
final class MercurePublishClientTest extends TestCase
{
    private const int MOST_SECONDS_A_WRITE_WAITS = 5;

    #[Test]
    public function theHubIsPublishedToThroughAClientThatGivesUp(): void
    {
        $file = Yaml::parseFile(\dirname(__DIR__, 2) . '/config/packages/mercure.yaml');

        $hubs = Type\shape([
            'mercure' => Type\shape([
                'hubs' => Type\dict(Type\string(), Type\shape(['http_client' => Type\string()], true)),
            ], true),
        ], true)->coerce($file);

        $clients = Type\shape([
            'framework' => Type\shape([
                'http_client' => Type\shape([
                    'scoped_clients' => Type\dict(Type\string(), Type\shape([
                        'timeout' => Type\num(),
                        'max_duration' => Type\num(),
                    ], true)),
                ], true),
            ], true),
        ], true)->coerce($file);

        $name = $hubs['mercure']['hubs']['default']['http_client'];
        $client = $clients['framework']['http_client']['scoped_clients'][$name] ?? null;

        self::assertNotNull($client, $name . ' is not a scoped client in mercure.yaml');
        self::assertGreaterThan(0, $client['max_duration']);
        self::assertLessThanOrEqual(
            self::MOST_SECONDS_A_WRITE_WAITS,
            $client['max_duration'],
            'A hub that hangs holds a committed write until PHP cuts it off and the device is told it failed.',
        );
        self::assertLessThanOrEqual($client['max_duration'], $client['timeout']);
    }
}
