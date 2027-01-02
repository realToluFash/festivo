<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\AI\Model\Setting;
use App\Domain\User\UserRegistrar;
use App\Entity\Event;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\AssistantContext;
use App\Enum\EventType;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DAMA\DoctrineTestBundle\Doctrine\DBAL\StaticDriver;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\Test;
use Psl\Async;
use Psl\DateTime\Duration;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use SensitiveParameter;
use Symfony\Component\Uid\Uuid;

/** Excluded from every CI run; `vendor/bin/phpunit --group slow` runs it (sc-3987). */
#[Group('slow')]
final class AssistantWorstCaseTest extends ApiTestCase
{
    use OnboardsAccounts;

    private const string API = __DIR__ . '/../..';

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    /** @var resource|null */
    private $server;

    private ?Uuid $userId = null;

    private ?Uuid $organisationId = null;

    protected function tearDown(): void
    {
        if (null !== $this->server) {
            \proc_terminate($this->server);
            \proc_close($this->server);
        }

        if (null !== $this->userId) {
            $connection = self::service(Connection::class);
            $connection->executeStatement('DELETE FROM assistant_interactions WHERE actor_id = :id', ['id' => $this->userId->toRfc4122()]);
            $connection->executeStatement('DELETE FROM organisations WHERE id = :id', ['id' => $this->organisationId?->toRfc4122()]);
            $connection->executeStatement('DELETE FROM users WHERE id = :id', ['id' => $this->userId->toRfc4122()]);
            StaticDriver::commit();
            StaticDriver::beginTransaction();
        }

        parent::tearDown();
    }

    /** @return iterable<string, array{AssistantContext}> */
    public static function contexts(): iterable
    {
        yield 'organiser' => [AssistantContext::Organiser];
        yield 'seating, beside an event (sc-3993)' => [AssistantContext::Seating];
        yield 'messages, beside an event (sc-3994)' => [AssistantContext::Messages];
        yield 'budget' => [AssistantContext::Budget];
    }

    #[Test]
    #[DataProvider('contexts')]
    public function aPrimaryThatTimesOutIsAnsweredByTheFallbackWithinTheWorstCase(AssistantContext $context): void
    {
        $token = $this->committedAccount();
        $organisation = $this->organisationId ?? self::fail('no organisation');
        $path = AssistantContext::Organiser !== $context
            ? '/api/assistant/events/' . $this->committedEvent($organisation)->toRfc4122() . '/chat'
            : '/api/assistant/organisations/' . $organisation->toRfc4122() . '/chat';
        $port = $this->serve();
        $started = \microtime(true);

        [$status, $body] = $this->post($port, $path, $token, $context->worstCaseSeconds() + 30, [
            'context' => $context->value,
            'messages' => [['role' => 'user', 'content' => '!slow-primary']],
        ]);
        $took = \microtime(true) - $started;

        self::assertSame(200, $status, $body);
        self::assertStringContainsString('on ' . Setting::fallback($context)->model, $body);
        self::assertGreaterThan($context->worstCaseSeconds() - 2, $took, 'the turn should take its context\'s worst case, past PHP\'s 30 s');
    }

    /** The server is another process, so the account it reads has to be committed, and is deleted again in tearDown. */
    private function committedAccount(): string
    {
        $user = self::service(UserRegistrar::class)->register('worst-case-' . Uuid::v4()->toBase58() . '@example.com', 'Waits', self::PASSWORD)->user;
        self::onboard($user);
        $membership = self::service(EntityManagerInterface::class)->getRepository(Membership::class)->findOneBy(['user' => $user->getId()]);
        self::assertInstanceOf(Membership::class, $membership);
        $this->userId = $user->getId();
        $this->organisationId = $membership->getOrganisation()->getId();
        StaticDriver::commit();
        StaticDriver::beginTransaction();

        return self::service(JWTTokenManagerInterface::class)->create(self::reloaded($user));
    }

    /** Deleted with its organisation in tearDown. */
    private function committedEvent(Uuid $organisationId): Uuid
    {
        $em = self::service(EntityManagerInterface::class);
        $lagos = new DateTimeZone('Africa/Lagos');
        $event = new Event($em->find(Organisation::class, $organisationId) ?? self::fail('no organisation'), 'Owambe', EventType::Wedding, new DateTimeImmutable('2030-03-06 14:00:00', $lagos), new DateTimeImmutable('2030-03-06 22:00:00', $lagos), 'NGN');
        $em->persist($event);
        $em->flush();
        StaticDriver::commit();
        StaticDriver::beginTransaction();

        return $event->getId();
    }

    private static function reloaded(User $user): User
    {
        return self::service(EntityManagerInterface::class)->find(User::class, $user->getId()) ?? self::fail('the account was not kept');
    }

    private function serve(): int
    {
        $port = self::freePort();
        $server = \proc_open(
            ['frankenphp', 'php-server', '--listen', '127.0.0.1:' . $port, '--root', self::API . '/public'],
            [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']],
            $pipes,
            self::API,
            [...\getenv(), 'APP_ENV' => 'test', 'APP_DEBUG' => '1'],
        );
        self::assertIsResource($server);
        $this->server = $server;
        self::awaitServer($port);

        return $port;
    }

    /**
     * @param array<string, mixed> $json
     *
     * @return array{int, string}
     */
    private function post(int $port, string $path, #[SensitiveParameter] string $token, int $timeout, array $json): array
    {
        $context = \stream_context_create(['http' => [
            'method' => 'POST',
            'header' => Str\join(['Content-Type: application/json', 'Accept-Language: en', 'Authorization: Bearer ' . $token], "\r\n"),
            'content' => Json\encode($json),
            'ignore_errors' => true,
            'timeout' => $timeout,
        ]]);
        $body = (string) \file_get_contents('http://127.0.0.1:' . $port . $path, context: $context);
        $lines = \http_get_last_response_headers() ?? [];

        return [(int) Str\split($lines[0] ?? '', ' ')[1], $body];
    }

    private static function awaitServer(int $port): void
    {
        \set_error_handler(static fn (): bool => true);

        try {
            for ($attempt = 0; $attempt < 100; ++$attempt) {
                $socket = \stream_socket_client('tcp://127.0.0.1:' . $port);
                if (false !== $socket) {
                    \fclose($socket);

                    return;
                }

                Async\sleep(Duration::milliseconds(50));
            }
        } finally {
            \restore_error_handler();
        }

        self::fail('the server did not start');
    }

    /** @return int<0, max> */
    private static function freePort(): int
    {
        $socket = \stream_socket_server('tcp://127.0.0.1:0');
        self::assertIsResource($socket);
        $name = (string) \stream_socket_get_name($socket, false);
        \fclose($socket);

        return Type\uint()->coerce(Str\after_last($name, ':'));
    }
}
