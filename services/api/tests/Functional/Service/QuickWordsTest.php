<?php

declare(strict_types=1);

namespace App\Tests\Functional\Service;

use App\Entity\Event;
use App\Entity\GuestRequest;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\RequestKind;
use App\Repository\EmailAddressRepository;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Str;
use Psl\Type;

/** sc-120206: Add request offers the words of Something for the table requests asked at two or more tables at this event. */
final class QuickWordsTest extends ServiceTestCase
{
    private int $minute = 0;

    #[Test]
    public function wordsAskedAtOneTableMakeNoQuickWordAndAtTwoTablesMakeOne(): void
    {
        $this->asked('Table 1', 'High chair');
        $this->asked('Table 1', 'High chair');
        $this->asked('Table 3', 'Tap water');
        self::assertSame([], $this->quickWords());

        $this->asked('Table 2', 'High chair');
        self::assertSame(['High chair'], $this->quickWords());
    }

    #[Test]
    public function onlySomethingForTheTableFeedsThem(): void
    {
        foreach ([RequestKind::Plate, RequestKind::Moment, RequestKind::Other] as $kind) {
            $this->asked('Table 1', 'Birthday song', $kind);
            $this->asked('Table 2', 'Birthday song', $kind);
        }

        self::assertSame([], $this->quickWords());
    }

    #[Test]
    public function wordsAreComparedTrimmedAndIgnoringCaseAndShownAsMostRecentlyTyped(): void
    {
        $this->asked('Table 1', '  high chair ');
        $this->asked('Table 2', 'High Chair', closed: true);

        self::assertSame(['High Chair'], $this->quickWords());
    }

    #[Test]
    public function theMostAskedComeFirstThenTheMostRecentlyAskedAndNoMoreThanFour(): void
    {
        foreach (['Straw', 'Napkins', 'Booster', 'Tap water', 'High chair'] as $words) {
            $this->asked('Table 1', $words);
            $this->asked('Table 2', $words);
        }
        $this->asked('Table 3', 'Napkins');

        self::assertSame(['Napkins', 'High chair', 'Tap water', 'Booster'], $this->quickWords());
    }

    #[Test]
    public function onlyWordsOfFortyCharactersOrFewerBecomeAQuickWord(): void
    {
        $forty = Str\repeat('é', 40);
        $longer = Str\repeat('x', 41);
        foreach (['Table 1', 'Table 2'] as $table) {
            $this->asked($table, $forty);
            $this->asked($table, $longer);
        }

        self::assertSame([$forty], $this->quickWords());
    }

    #[Test]
    public function withoutTheFloorTheQuickWordsAreRefused(): void
    {
        $reader = $this->account('ola@lagoslights.example', 'Ola Reader');
        foreach (self::service(EmailAddressRepository::class)->findBy(['user' => $reader]) as $email) {
            $email->setVerifiedAt(new DateTimeImmutable());
        }
        self::em()->flush();
        $this->as('POST', '/api/events/' . $this->event->getId()->toRfc4122() . '/people', ['address' => 'ola@lagoslights.example', 'role' => 'can_view']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $this->caller = $reader;

        $this->as('GET', $this->path());
        $this->assertRefused(403, ErrorCode::PermissionRequired->type());
    }

    private function asked(string $table, string $words, RequestKind $kind = RequestKind::Table, bool $closed = false): void
    {
        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $at = new DateTimeImmutable('2027-03-06T19:00:00Z')->modify('+' . ++$this->minute . ' minutes');
        $request = new GuestRequest($event, $table, null, $kind, $words, $owner, $at);

        if ($closed) {
            $request->finish($owner, $at);
        }

        self::em()->persist($request);
        self::em()->flush();
    }

    /** @return list<string> */
    private function quickWords(): array
    {
        $body = $this->as('GET', $this->path());
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return Type\shape(['words' => Type\vec(Type\string())])->coerce($body)['words'];
    }

    private function path(): string
    {
        return '/api/events/' . $this->event->getId()->toRfc4122() . '/service/requests/quick-words';
    }
}
