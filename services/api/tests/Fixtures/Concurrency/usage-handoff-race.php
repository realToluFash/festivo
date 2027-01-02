<?php

declare(strict_types=1);

// For UsageRaceTest, in its own process. "hold <organisation id>" reserves one SMS, dates it 25 hours back and prints its id.
// "hand-off <unix start> <reservation id>" prints handed or stopped; "release <unix start>" prints released or kept, and "release-handed-off <unix start>" the same for the 30-day release; each prints late when it missed the instant.

use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\UsageMeter;
use App\Enum\UsageKind;
use App\Kernel;
use Doctrine\DBAL\Connection;
use Psl\Async;
use Psl\DateTime\Duration;
use Psl\IO;
use Psl\Iter;
use Psl\Type;
use Symfony\Component\Dotenv\Dotenv;
use Symfony\Component\Uid\Uuid;

require \dirname(__DIR__, 3) . '/vendor/autoload.php';

$arguments = Type\vec(Type\string())->coerce($argv);
$_SERVER['APP_ENV'] = 'test';
$_ENV['APP_ENV'] = 'test';
new Dotenv()->bootEnv(\dirname(__DIR__, 3) . '/.env');

$kernel = new Kernel('test', true);
$kernel->boot();
$container = Type\instance_of(Symfony\Component\DependencyInjection\ContainerInterface::class)->coerce($kernel->getContainer()->get('test.service_container'));
$meter = Type\instance_of(UsageMeter::class)->coerce($container->get(UsageMeter::class));

if ('hold' === $arguments[1]) {
    $hold = $meter->reserve(Uuid::fromString($arguments[2]), new MeteredUse(UsageKind::Sms, 1, 'NG'));
    Type\instance_of(Connection::class)->coerce($container->get('doctrine.dbal.default_connection'))->executeStatement(
        "UPDATE usage_reservations SET reserved_at = reserved_at - INTERVAL '25 hours', due_at = due_at - INTERVAL '25 hours' WHERE id = ?",
        [$hold->reservationId->toRfc4122()],
    );
    IO\write($hold->reservationId->toRfc4122());

    exit(0);
}

$wait = Type\float()->coerce($arguments[2]) - \microtime(true);

if ($wait <= 0) {
    IO\write('late');

    exit(0);
}

Async\sleep(Duration::milliseconds((int) ($wait * 1_000)));

if ('hand-off' === $arguments[1]) {
    IO\write($meter->handOff(Uuid::fromString($arguments[3])) ? 'handed' : 'stopped');
} else {
    $released = $meter->releaseExpired();
    IO\write(Iter\is_empty('release' === $arguments[1] ? $released->stopped : $released->unreported) ? 'kept' : 'released');
}
