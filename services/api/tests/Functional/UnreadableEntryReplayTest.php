<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Deletion\Command\ReplayDeletionsCommand;
use App\Deletion\DeletionRecords;
use App\Deletion\DeletionReplay;
use App\Deletion\KeptEntries;
use App\Domain\Guest\Command\ReplayGuestErasuresCommand;
use App\Domain\Guest\TheirData\ErasureRecords;
use App\Domain\Guest\TheirData\GuestErasures;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\User;
use App\Enum\RecordedDeletionKind;
use App\Storage\ObjectStore;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use AsyncAws\S3\S3Client;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Type;
use Psr\Log\NullLogger;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\NullOutput;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\Uid\Uuid;

/** In a bucket of its own: an entry that cannot be read would fail every other test that replays the shared one. */
final class UnreadableEntryReplayTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string NOW = '2027-01-17 13:20:00';

    private string $bucket;

    private ObjectStore $objectStore;

    private User $owner;

    private string $guest;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable(self::NOW));
        $this->bucket = 'unreadable-entries-' . Uuid::v7()->toRfc4122();
        self::service(S3Client::class)->createBucket(['Bucket' => $this->bucket])->resolve();
        $this->objectStore = new ObjectStore(self::service(S3Client::class), $this->bucket, $this->bucket, '');
        $clock = new MockClock(self::NOW);
        $keptEntries = new KeptEntries($this->objectStore, new NullLogger());
        self::getContainer()->set(DeletionRecords::class, new DeletionRecords($this->objectStore, $clock, $keptEntries));
        self::getContainer()->set(ErasureRecords::class, new ErasureRecords($this->objectStore, $clock, $keptEntries));

        $this->owner = self::service(UserRegistrar::class)->register('folake@ire.events', 'Folake', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $event = $this->idIn($this->send('POST', '/api/orgs/' . $organisation->getId()->toRfc4122() . '/events', ['name' => 'Wedding', 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']), 'event');
        $this->guest = $this->idIn($this->send('POST', '/api/events/' . $event . '/guests', ['fullName' => 'Adaeze']), 'guest');
    }

    protected function tearDown(): void
    {
        foreach ($this->objectStore->keptUnder('') as $key) {
            $this->objectStore->discardKept($key);
        }

        self::service(S3Client::class)->deleteBucket(['Bucket' => $this->bucket])->resolve();
        parent::tearDown();
    }

    #[Test]
    public function aGuestAReadableEntryTookOffTheListStaysOnItBesideAnUnreadableEntry(): void
    {
        foreach (['a-readable', 'c-readable'] as $name) {
            $this->objectStore->keep(DeletionRecords::PREFIX . $name . '.json', Json\encode(['kind' => RecordedDeletionKind::Guest->value, 'ids' => [$this->guest], 'at' => '2027-01-17T13:00:00Z', 'putBack' => false, 'by' => null, 'removal' => null]), 'application/json');
        }

        $unreadable = $this->unreadable(DeletionRecords::PREFIX);

        self::assertSame(Command::FAILURE, $this->replayDeletions());
        self::assertNull($this->column('removed_at'));

        $this->objectStore->discardKept($unreadable);
        self::assertSame(Command::SUCCESS, $this->replayDeletions());
        self::assertNotNull($this->column('removed_at'), 'the readable entry alone takes the guest off the list');
    }

    #[Test]
    public function aGuestAReadableEntryErasedIsNotErasedBesideAnUnreadableEntry(): void
    {
        foreach (['a-readable', 'c-readable'] as $name) {
            $this->objectStore->keep(ErasureRecords::PREFIX . $name . '.json', Json\encode(['erasedAt' => '2027-01-17T13:00:00Z', 'guests' => [$this->guest], 'events' => []]), 'application/json');
        }

        $unreadable = $this->unreadable(ErasureRecords::PREFIX);

        self::assertSame(Command::FAILURE, $this->replayErasures());
        self::assertNull($this->column('erased_at'));

        $this->objectStore->discardKept($unreadable);
        self::assertSame(Command::SUCCESS, $this->replayErasures());
        self::assertNotNull($this->column('erased_at'), 'the readable entry alone erases the guest');
    }

    private function unreadable(string $prefix): string
    {
        $key = $prefix . 'b-not-json.json';
        $this->objectStore->keep($key, 'not json', 'application/json');

        return $key;
    }

    private function replayDeletions(): int
    {
        self::em()->clear();

        return (new ReplayDeletionsCommand(self::service(DeletionReplay::class)))(new SymfonyStyle(new ArrayInput([]), new NullOutput()));
    }

    private function replayErasures(): int
    {
        self::em()->clear();

        return (new ReplayGuestErasuresCommand(self::service(GuestErasures::class)))(new SymfonyStyle(new ArrayInput([]), new NullOutput()));
    }

    private function column(string $name): mixed
    {
        return self::service(Connection::class)->fetchOne('SELECT ' . $name . ' FROM guests WHERE id = :id', ['id' => $this->guest]);
    }

    /** @param array<string, mixed> $body */
    private function idIn(array $body, string $member): string
    {
        self::assertResponseStatusCodeSame(201, Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body[$member] ?? null)['id'];
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return array<string, mixed>
     */
    private function send(string $method, string $path, array $body): array
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
        ], content: Json\encode($body));

        return Type\dict(Type\string(), Type\mixed())->coerce(Json\decode((string) $this->client->getResponse()->getContent()));
    }
}
