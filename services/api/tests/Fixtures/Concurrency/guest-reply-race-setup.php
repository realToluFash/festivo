<?php

declare(strict_types=1);

// Live events with two invited guests each, committed so other processes see them, for GuestReplyRaceTest, which deletes them again; prints their ids and the guests' link tokens as JSON.
// php guest-reply-race-setup.php <events>

use App\Domain\Guest\Link\InvitationLinks;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Guest;
use App\Kernel;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Psl\IO;
use Psl\Json;
use Psl\SecureRandom;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Dotenv\Dotenv;
use Symfony\Component\HttpFoundation\Request;

require \dirname(__DIR__, 3) . '/vendor/autoload.php';

[, $events] = Type\shape([Type\string(), Type\string()])->coerce($argv);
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
$links = Type\instance_of(InvitationLinks::class)->coerce($container->get(InvitationLinks::class));

$send = static function (string $method, string $path, ?array $body = null) use ($kernel, $token): array {
    $response = $kernel->handle(Request::create($path, $method, server: [
        'CONTENT_TYPE' => 'application/json',
        'HTTP_AUTHORIZATION' => 'Bearer ' . $token,
    ], content: null === $body ? null : Json\encode($body)));
    $raw = (string) $response->getContent();

    return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
};

$made = Vec\map(Vec\range(1, Type\positive_int()->coerce((int) $events)), static function (int $number) use ($send, $organisation, $entityManager, $container, $links): array {
    $event = Type\shape(['event' => Type\shape(['id' => Type\string()], true)], true)->coerce($send('POST', '/api/orgs/' . $organisation->getId()->toRfc4122() . '/events', [
        'name' => 'Race ' . $number, 'type' => 'wedding', 'startsAt' => '2030-06-12T16:00', 'endsAt' => '2030-06-13T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN',
    ]))['event']['id'];
    $entityManager->getConnection()->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $event]);
    $send('POST', '/api/events/' . $event . '/make-live');

    $guests = Vec\map(['Tomi', 'Kemi'], static function (string $name) use ($send, $event, $container, $links): array {
        $id = Type\shape(['guest' => Type\shape(['id' => Type\string()], true)], true)->coerce($send('POST', '/api/events/' . $event . '/guests', ['fullName' => $name . ' ' . SecureRandom\string(6)]))['guest']['id'];
        $guest = Type\instance_of(Guest::class)->coerce(Type\instance_of(EntityManagerInterface::class)->coerce($container->get(EntityManagerInterface::class))->find(Guest::class, $id));

        return ['id' => $id, 'token' => Type\string()->coerce(Str\after($links->linkOf($guest), '/i/'))];
    });

    return ['eventId' => $event, 'guests' => $guests];
});

IO\write(Json\encode(['userId' => $user->getId()->toRfc4122(), 'organisationId' => $organisation->getId()->toRfc4122(), 'events' => $made]));
