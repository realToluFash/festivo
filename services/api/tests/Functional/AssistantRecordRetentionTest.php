<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Deletion\Restorer;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\AssistantInteraction;
use App\Entity\AssistantToolCall;
use App\Entity\Organisation;
use App\Enum\Actor;
use App\Enum\DeletedKind;
use App\Enum\ToolCallOutcome;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\Uid\Uuid;

/** sc-207056: the assistant's per-use records go with their organisation's purge, or after 30 days when they name none. */
final class AssistantRecordRetentionTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    private const string DELETED_AT = '2026-10-17 13:20:00';

    private const string WINDOW_CLOSES = '2026-11-16 13:20:00';

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private EntityManagerInterface $em;

    private Organisation $organisation;

    private Organisation $other;

    protected function setUp(): void
    {
        parent::setUp();
        self::mockTime(new DateTimeImmutable(self::DELETED_AT));
        $this->em = self::service(EntityManagerInterface::class);
        $owner = self::service(UserRegistrar::class)->register('folake@ire.events', 'Folake Adeyemi', self::PASSWORD)->user;
        self::onboard($owner, withOrganisation: false);
        $founder = self::service(OrganisationFounder::class);
        $this->organisation = $founder->found($owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        $this->other = $founder->found($owner, 'Elsewhere', 'NG', 'Africa/Lagos');
        $this->em->flush();
    }

    #[Test]
    public function aPurgeRemovesEveryRecordOfItsOrganisationAndNoOtherOrganisations(): void
    {
        $id = $this->organisation->getId();
        $gone = [
            $this->turn($id, '2026-11-16 13:00:00'),
            $this->turn($id, '2026-10-01 09:00:00', event: Uuid::v7()),
            $this->turn($id, '2026-01-01 09:00:00', erased: true),
            $this->call($id, '2026-11-16 13:00:00'),
            $this->call($id, '2026-10-01 09:00:00', event: Uuid::v7()),
            $this->call($id, '2026-01-01 09:00:00', erased: true),
        ];
        $kept = [
            $this->turn($this->other->getId(), '2026-11-16 13:00:00'),
            $this->turn($this->other->getId(), '2026-01-01 09:00:00', erased: true),
            $this->call($this->other->getId(), '2026-11-16 13:00:00'),
            $this->call($this->other->getId(), '2026-01-01 09:00:00', erased: true),
        ];
        $this->deleteTheOrganisation();

        $this->pruneAt(self::WINDOW_CLOSES);

        self::assertSame([], $this->remaining($gone));
        self::assertSame($kept, $this->remaining($kept));

        $this->pruneAt(self::WINDOW_CLOSES);
        self::assertSame($kept, $this->remaining($kept), 'a repeated cleanup changes nothing');
    }

    #[Test]
    public function anOrganisationRestoredInsideItsWindowKeepsItsRecords(): void
    {
        $records = [$this->turn($this->organisation->getId(), '2026-01-01 09:00:00', erased: true), $this->call($this->organisation->getId(), '2026-01-01 09:00:00', erased: true)];
        $this->deleteTheOrganisation();

        $this->pruneAt('2026-11-16 13:19:59');
        self::assertSame($records, $this->remaining($records));

        self::service(Restorer::class)->restore(DeletedKind::Organisation, $this->organisation->getId(), 'Adaeze from support');
        $this->pruneAt('2026-12-16 13:20:00');
        self::assertSame($records, $this->remaining($records));
    }

    #[Test]
    public function aRecordOfAnOrganisationPurgedBeforeThisExistedGoesOnTheNextRun(): void
    {
        $left = [$this->turn(Uuid::v7(), '2026-10-17 13:00:00'), $this->call(Uuid::v7(), '2026-10-17 13:00:00'), $this->turn(Uuid::v7(), '2026-01-01 09:00:00', erased: true)];

        $this->pruneAt(self::DELETED_AT);

        self::assertSame([], $this->remaining($left));
    }

    #[Test]
    public function aTurnThatNamesNoOrganisationGoesOnceItIsOlderThanThirtyDays(): void
    {
        $older = $this->turn(null, '2026-10-17 13:19:59');
        $erased = $this->turn(null, '2026-01-01 09:00:00', erased: true);
        $exactly = $this->turn(null, '2026-10-17 13:20:00');
        $newer = $this->turn(null, '2026-10-17 13:20:01');

        $this->pruneAt(self::WINDOW_CLOSES);

        self::assertSame([$exactly, $newer], $this->remaining([$older, $erased, $exactly, $newer]));
    }

    private function deleteTheOrganisation(): void
    {
        $this->organisation->setDeletedAt(new DateTimeImmutable(self::DELETED_AT));
        $this->em->flush();
    }

    private function pruneAt(string $now): void
    {
        self::mockTime(new DateTimeImmutable($now));
        $tester = new CommandTester(new Application(self::$kernel ?? self::bootKernel())->find('app:prune-deleted'));
        $tester->execute([]);
        $tester->assertCommandIsSuccessful();
    }

    private function turn(?Uuid $organisation, string $at, ?Uuid $event = null, bool $erased = false): string
    {
        $turn = new AssistantInteraction(
            actorType: Actor::User,
            actorId: $erased ? null : Uuid::v7(),
            actorLabel: null,
            sessionId: 'session-abc',
            organisationId: $organisation,
            eventId: $event,
            context: 'organiser',
            usageFeature: 'assistant.organiser',
            provider: 'scripted',
            model: 'scripted-1',
            locale: 'en',
            outcome: 'answered',
            systemPrompt: $erased ? null : 'You are the assistant inside Soirely',
            userPrompt: $erased ? null : 'Is Ada Obi seated?',
            resourceContext: null,
            toolsOffered: [],
        );
        $this->em->persist($turn);

        return $this->recorded('assistant_interactions', $turn->getId(), $at, $erased ? ['text_erased_at' => $at] : []);
    }

    private function call(Uuid $organisation, string $at, ?Uuid $event = null, bool $erased = false): string
    {
        $call = new AssistantToolCall(Actor::User, $erased ? null : Uuid::v7(), 'session-abc', 'call-1', $organisation, $event, 'move_guest', ['guest' => 'Ada Obi'], ToolCallOutcome::Answered);
        $this->em->persist($call);

        return $this->recorded('assistant_tool_calls', $call->getId(), $at, $erased ? ['arguments' => null, 'arguments_erased_at' => $at] : []);
    }

    /** @param array<string, ?string> $columns */
    private function recorded(string $table, Uuid $id, string $at, array $columns): string
    {
        $this->em->flush();
        $this->em->getConnection()->update($table, ['occurred_at' => $at, ...$columns], ['id' => $id->toRfc4122()]);

        return $id->toRfc4122();
    }

    /**
     * @param list<string> $ids
     *
     * @return list<string> those of them still stored, in the order given
     */
    private function remaining(array $ids): array
    {
        $stored = Type\vec(Type\string())->coerce($this->em->getConnection()->fetchFirstColumn(
            'SELECT id FROM assistant_interactions UNION ALL SELECT id FROM assistant_tool_calls',
        ));

        return Vec\filter($ids, static fn (string $id): bool => Iter\contains($stored, $id));
    }
}
