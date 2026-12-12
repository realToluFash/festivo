<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\User\UnverifiedAccountPruner;
use App\Domain\User\UserRegistrar;
use App\Entity\PhoneNumber;
use App\Entity\RefreshToken;
use App\Entity\User;
use App\Enum\AccountOrigin;
use App\Repository\EmailAddressRepository;
use App\Repository\UserRepository;
use App\Tests\ApiTestCase;
use DateTimeImmutable;
use LogicException;
use PHPUnit\Framework\Attributes\Test;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\Uid\Uuid;

final class UnverifiedAccountPruneTest extends ApiTestCase
{
    use ClockSensitiveTrait;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    #[Test]
    public function anAccountUnverifiedAfterSevenDaysIsDeleted(): void
    {
        $id = $this->register('never@example.com');

        self::mockTime('+7 days +1 minute');
        $this->prune();

        self::assertNull($this->find($id));
        self::assertNull(self::service(EmailAddressRepository::class)->findOneByAddress('never@example.com'), 'the address is free');
    }

    #[Test]
    public function anAccountInsideItsWeekIsKept(): void
    {
        $id = $this->register('this-week@example.com');

        self::mockTime('+6 days');
        $this->prune();

        self::assertNotNull($this->find($id));
    }

    #[Test]
    public function aVerifiedAccountIsKeptHoweverOld(): void
    {
        $id = $this->register('verified@example.com');
        $address = self::service(EmailAddressRepository::class)->findOneByAddress('verified@example.com');
        self::assertNotNull($address);
        $address->setVerifiedAt(new DateTimeImmutable());
        self::em()->flush();

        self::mockTime('+30 days');
        $this->prune();

        self::assertNotNull($this->find($id));
    }

    #[Test]
    public function anAccountWithOnlyAVerifiedMobileNumberIsKeptHoweverOld(): void
    {
        $id = $this->staffAccount('+2348031110017', verified: true);

        self::mockTime('+30 days');

        $this->assertPruned(0);
        self::assertNotNull($this->find($id));
    }

    #[Test]
    public function anAccountWhoseMobileNumberWasNeverVerifiedIsDeleted(): void
    {
        $id = $this->staffAccount('+2348031110018', verified: false);

        self::mockTime('+8 days');

        $this->assertPruned(1);
        self::assertNull($this->find($id));
    }

    #[Test]
    public function anOldDoorCodeAccountIsKeptWhileASessionIsLiveAndGoesOnceTheLastHasExpired(): void
    {
        $id = $this->doorCodeAccount(sessionsLast: ['+9 days', '+20 days']);

        self::mockTime('+10 days');
        $this->assertPruned(0);
        self::assertNotNull($this->find($id), 'one session expired, the other is live');

        self::mockTime('+11 days');
        $this->assertPruned(1);
        self::assertNull($this->find($id));
    }

    #[Test]
    public function anOldDoorCodeAccountGoesOnceItsLastSessionWasSignedOut(): void
    {
        $id = $this->doorCodeAccount(sessionsLast: ['+60 days']);

        self::mockTime('+8 days');
        $this->assertPruned(0);

        $session = self::em()->getRepository(RefreshToken::class)->findOneBy(['user' => $id]) ?? self::fail('no session');
        $session->setRevokedAt(new DateTimeImmutable());
        self::em()->flush();

        $this->assertPruned(1);
        self::assertNull($this->find($id));
    }

    /** Registering starts a session, so only a door-code account's may hold the prune off. */
    #[Test]
    public function aLiveSessionDoesNotKeepAnUnverifiedEmailSignUp(): void
    {
        $id = $this->register('signed-in@example.com');
        self::em()->persist(new RefreshToken($this->find($id) ?? self::fail('no account'), 'signed-in', new DateTimeImmutable('+60 days')));
        self::em()->flush();

        self::mockTime('+8 days');

        $this->assertPruned(1);
        self::assertNull($this->find($id));
    }

    #[Test]
    public function itDeletesMoreAccountsThanOneBatchHolds(): void
    {
        $ids = [];
        for ($i = 0; $i < 5; ++$i) {
            $ids[] = $this->register('batch-' . $i . '@example.com');
        }

        self::mockTime('+8 days');
        $deleted = self::service(UnverifiedAccountPruner::class)->prune(2);

        self::assertGreaterThanOrEqual(5, $deleted);
        foreach ($ids as $id) {
            self::assertNull($this->find($id));
        }
    }

    #[Test]
    public function aDryRunCountsAndDeletesNothing(): void
    {
        $id = $this->register('dry-run@example.com');

        self::mockTime('+8 days');
        $output = $this->prune(['--dry-run' => true]);

        self::assertMatchesRegularExpression('/Would delete [1-9]\d* unverified accounts\./', $output);
        self::assertNotNull($this->find($id));
    }

    /** The dry run's count first, then a real run deleting the same number. */
    private function assertPruned(int $accounts): void
    {
        self::assertStringContainsString('Would delete ' . $accounts . ' unverified accounts.', $this->prune(['--dry-run' => true]));
        self::assertStringContainsString('Deleted ' . $accounts . ' unverified accounts,', $this->prune());
    }

    private function staffAccount(string $number, bool $verified): Uuid
    {
        $user = new User('Ada Obi', null, AccountOrigin::Staff);
        $phone = new PhoneNumber($user, $number, true, 'NG');
        $phone->setVerifiedAt($verified ? new DateTimeImmutable() : null);
        $user->addPhoneNumber($phone);
        self::em()->persist($user);
        self::em()->flush();

        return $user->getId();
    }

    /** @param non-empty-list<string> $sessionsLast */
    private function doorCodeAccount(array $sessionsLast): Uuid
    {
        $user = new User('Door device', null, AccountOrigin::DoorCode);
        self::em()->persist($user);

        foreach ($sessionsLast as $lasts) {
            self::em()->persist(new RefreshToken($user, 'door ' . $lasts, new DateTimeImmutable($lasts)));
        }

        self::em()->flush();

        return $user->getId();
    }

    /** @param array<string, mixed> $input */
    private function prune(array $input = []): string
    {
        $application = new Application(self::$kernel ?? throw new LogicException('No kernel.'));
        $tester = new CommandTester($application->find('app:prune-unverified-accounts'));
        $tester->execute($input);
        $tester->assertCommandIsSuccessful();

        return $tester->getDisplay();
    }

    private function register(string $address): Uuid
    {
        $result = self::service(UserRegistrar::class)->register($address, 'Unverified', self::PASSWORD);

        return $result->user->getId();
    }

    private function find(Uuid $id): ?User
    {
        self::em()->clear();

        return self::service(UserRepository::class)->find($id);
    }
}
