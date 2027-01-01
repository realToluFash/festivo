<?php

declare(strict_types=1);

// One guest's WhatsApp agreement recorded at an agreed instant, in its own process, for WhatsAppConsentRaceTest; prints done or late.
// php whatsapp-consent-race.php <unix start> <guest id> <guest|host> <host user id>

use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Entity\Guest;
use App\Entity\User;
use App\Enum\WhatsAppConsentHow;
use App\Enum\WhatsAppConsentSource;
use App\Kernel;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Async;
use Psl\DateTime\Duration;
use Psl\IO;
use Psl\Type;
use Symfony\Component\Dotenv\Dotenv;

require \dirname(__DIR__, 3) . '/vendor/autoload.php';

[, $startAt, $guestId, $who, $userId] = Type\shape([Type\string(), Type\string(), Type\string(), Type\union(Type\literal_scalar('guest'), Type\literal_scalar('host')), Type\string()])->coerce($argv);
$_SERVER['APP_ENV'] = 'test';
$_ENV['APP_ENV'] = 'test';
new Dotenv()->bootEnv(\dirname(__DIR__, 3) . '/.env');

$kernel = new Kernel('test', true);
$kernel->boot();
$container = Type\instance_of(Symfony\Component\DependencyInjection\ContainerInterface::class)->coerce($kernel->getContainer()->get('test.service_container'));
$consents = Type\instance_of(WhatsAppConsents::class)->coerce($container->get(WhatsAppConsents::class));
$entityManager = Type\instance_of(EntityManagerInterface::class)->coerce($container->get(EntityManagerInterface::class));
$guest = Type\instance_of(Guest::class)->coerce($entityManager->find(Guest::class, $guestId));
$host = Type\instance_of(User::class)->coerce($entityManager->find(User::class, $userId));

$wait = Type\float()->coerce($startAt) - \microtime(true);
// Late means staggered, and staggered calls pass with or without the lock: the test must know.
if ($wait <= 0) {
    IO\write('late');

    exit(0);
}

Async\sleep(Duration::milliseconds((int) ($wait * 1_000)));

if ('host' === $who) {
    $consents->byHost($guest, $host, WhatsAppConsentHow::InPerson);
} else {
    $consents->byGuest($guest, WhatsAppConsentSource::CheckAndSend, ['label' => 'Send me updates on WhatsApp', 'line' => 'Soirely sends them on behalf of Race Events. Reply STOP at any time to end them.', 'language' => 'en']);
}
IO\write('done');
