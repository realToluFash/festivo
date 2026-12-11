<?php

declare(strict_types=1);

// An empty event of an Enterprise organisation, committed so another process sees it, for GuestImportMemoryTest, which deletes it again; prints its ids and an owner's token as JSON.
// php guest-import-setup.php

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\UserRegistrar;
use App\Enum\Plan;
use App\Kernel;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Psl\IO;
use Psl\Json;
use Psl\SecureRandom;
use Psl\Str;
use Psl\Type;
use Symfony\Component\Dotenv\Dotenv;
use Symfony\Component\HttpFoundation\Request;

require \dirname(__DIR__, 3) . '/vendor/autoload.php';

$_SERVER['APP_ENV'] = 'test';
$_ENV['APP_ENV'] = 'test';
new Dotenv()->bootEnv(\dirname(__DIR__, 3) . '/.env');

$kernel = new Kernel('test', true);
$kernel->boot();
$container = Type\instance_of(Symfony\Component\DependencyInjection\ContainerInterface::class)->coerce($kernel->getContainer()->get('test.service_container'));
$entityManager = Type\instance_of(EntityManagerInterface::class)->coerce($container->get(EntityManagerInterface::class));

$address = Str\lowercase('import-' . SecureRandom\string(8) . '@ire.events');
$user = Type\instance_of(UserRegistrar::class)->coerce($container->get(UserRegistrar::class))->register($address, 'Funmi Adeyemi', 'a decent passphrase')->user;
$user->getPrimaryEmailAddress()?->setVerifiedAt(new DateTimeImmutable());
$user->markDetailsSaved();
$organisation = Type\instance_of(OrganisationFounder::class)->coerce($container->get(OrganisationFounder::class))->found($user, 'Ìrè Events', 'NG', 'Africa/Lagos');
$entityManager->flush();
Type\instance_of(PlanChanger::class)->coerce($container->get(PlanChanger::class))->change($organisation, Plan::Enterprise, 'Ada at Soirely', 'A test imports a file at the row limit.');
$entityManager->flush();
$token = Type\instance_of(JWTTokenManagerInterface::class)->coerce($container->get(JWTTokenManagerInterface::class))->create($user);

$response = $kernel->handle(Request::create('/api/orgs/' . $organisation->getId()->toRfc4122() . '/events', 'POST', server: [
    'CONTENT_TYPE' => 'application/json',
    'HTTP_AUTHORIZATION' => 'Bearer ' . $token,
], content: Json\encode([
    'name' => "Amara & Tobi's wedding",
    'type' => 'wedding',
    'startsAt' => '2030-11-14T16:00',
    'endsAt' => '2030-11-15T02:00',
    'timeZone' => 'Africa/Lagos',
    'currency' => 'NGN',
])));
$event = Type\shape(['event' => Type\shape(['id' => Type\string()], true)], true)->coerce(Json\decode((string) $response->getContent()))['event']['id'];

IO\write(Json\encode(['token' => $token, 'address' => $address, 'userId' => $user->getId()->toRfc4122(), 'organisationId' => $organisation->getId()->toRfc4122(), 'eventId' => $event]));
