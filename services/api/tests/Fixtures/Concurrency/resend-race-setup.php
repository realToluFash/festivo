<?php

declare(strict_types=1);

// A live event with one guest whose email bounced, its email since changed, committed so other processes see it, for ResendRaceTest, which deletes it again; prints its ids and a token as JSON.

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Kernel;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Psl\IO;
use Psl\Json;
use Psl\SecureRandom;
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

$user = Type\instance_of(UserRegistrar::class)->coerce($container->get(UserRegistrar::class))->register('race-' . SecureRandom\string(8) . '@ire.events', 'Person', 'a decent passphrase')->user;
$user->getPrimaryEmailAddress()?->setVerifiedAt(new DateTimeImmutable());
$user->markDetailsSaved();
$organisation = Type\instance_of(OrganisationFounder::class)->coerce($container->get(OrganisationFounder::class))->found($user, 'Race Events', 'NG', 'Africa/Lagos');
$entityManager->flush();
$token = Type\instance_of(JWTTokenManagerInterface::class)->coerce($container->get(JWTTokenManagerInterface::class))->create($user);

$send = static function (string $method, string $path, ?array $body = null) use ($kernel, $token): array {
    $response = $kernel->handle(Request::create($path, $method, server: [
        'CONTENT_TYPE' => 'application/json',
        'HTTP_AUTHORIZATION' => 'Bearer ' . $token,
    ], content: null === $body ? null : Json\encode($body)));
    $raw = (string) $response->getContent();

    return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
};

$event = Type\shape(['event' => Type\shape(['id' => Type\string()], true)], true)->coerce($send('POST', '/api/orgs/' . $organisation->getId()->toRfc4122() . '/events', [
    'name' => 'Race', 'type' => 'wedding', 'startsAt' => '2030-06-12T16:00', 'endsAt' => '2030-06-13T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN',
]))['event']['id'];
$connection = $entityManager->getConnection();
$connection->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $event]);
$send('POST', '/api/events/' . $event . '/make-live');
$guest = Type\shape(['guest' => Type\shape(['id' => Type\string()], true)], true)->coerce($send('POST', '/api/events/' . $event . '/guests', [
    'fullName' => 'Olu ' . SecureRandom\string(6),
    'email' => 'olu@example.test',
]))['guest']['id'];
$message = Type\shape(['id' => Type\string()], true)->coerce($send('POST', '/api/events/' . $event . '/messages', ['audience' => 'all', 'message' => 'Hello', 'channels' => ['email']]))['id'];
$connection->executeStatement("UPDATE notification_deliveries SET status = 'sent', provider_report = 'bounced', finished_at = NOW() WHERE source_id = :id", ['id' => $message]);
$connection->executeStatement("UPDATE guests SET email = 'olu.new@example.test' WHERE id = :id", ['id' => $guest]);

IO\write(Json\encode(['userId' => $user->getId()->toRfc4122(), 'organisationId' => $organisation->getId()->toRfc4122(), 'eventId' => $event, 'messageId' => $message, 'token' => $token]));
