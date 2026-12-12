<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Tests\FunctionalTestCase;
use App\Tests\Traits\LoadsRateCards;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Exception\DriverException;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** sc-149052: staff load Meta's rate cards, check one first, and take back one not yet in force. */
final class RateCardCommandsTest extends FunctionalTestCase
{
    use ClockSensitiveTrait;
    use LoadsRateCards;

    protected function setUp(): void
    {
        parent::setUp();

        self::mockTime(new DateTimeImmutable('2026-12-12T10:30:00Z'));
    }

    #[Test]
    #[TestWith(['2027-01-01', '2027-01-01T00:00:00+00:00'])]
    #[TestWith(['2026-12-12', '2026-12-12T10:30:00+00:00'])]
    #[TestWith(['2026-10-01', '2026-12-12T10:30:00+00:00'])]
    public function aLoadSaysWhenItsCardAppliesAndIsAudited(string $date, string $from): void
    {
        [$exit, $printed] = self::load(self::STAND_IN, $date);

        self::assertSame(0, $exit, $printed);
        self::assertStringEndsWith('is loaded and applies from ' . $from, $printed);
        self::assertSame(
            ['whatsapp_rate_card.loaded', 'Ada at Soirely', ['effectiveOn' => [null, $date], 'appliesFrom' => [null, $from], 'note' => [null, 'For this test']]],
            self::audited(),
        );
    }

    #[Test]
    public function aDryRunPrintsTheMarketsAndLoadsAndRecordsNothing(): void
    {
        [$exit, $printed] = self::ran('app:whatsapp-rates:load', ['file' => self::STAND_IN, 'effective-date' => '2027-01-01', '--dry-run' => true]);

        self::assertSame([0, 0, null], [$exit, self::cards(), self::audited()]);
        self::assertSame(Str\join([
            'North America: 2 countries',
            'Germany: 1 country',
            'Rest of Western Europe: 3 countries',
            'Rest of Asia Pacific: 2 countries',
            'Other: names none',
            '4 markets naming 8 countries, plus Other',
            'The WhatsApp rate card effective 2027-01-01 would be loaded and apply from 2027-01-01T00:00:00+00:00',
        ], "\n"), $printed);
    }

    #[Test]
    public function aCardThatIsRefusedLoadsNothingAndItsDryRunSaysTheSame(): void
    {
        $file = self::cardFile(['markets' => [['name' => 'Germany', 'utility' => 0.07, 'countries' => ['DE']]]]);

        [$exit, $printed] = self::load($file, '2027-01-01');
        $dry = self::ran('app:whatsapp-rates:load', ['file' => $file, 'effective-date' => '2027-01-01', '--dry-run' => true]);

        self::assertStringContainsString('Germany has no marketing price.', $printed);
        self::assertSame([1, [$exit, $printed], 0, null], [$exit, $dry, self::cards(), self::audited()]);
    }

    /** sc-159410 */
    #[Test]
    #[TestWith([''])]
    #[TestWith(['{"markets": [{"name": "Other", "utility": 0.01, "marketing": 0.02}]'])]
    #[TestWith(['{"markets": [{"name": "Other", "utility": 0.01, "marketing": 0.02},]}'])]
    public function aFileThatIsNotJsonIsRefusedByNameAndItsDryRunSaysTheSame(string $written): void
    {
        $file = self::rawCardFile($written);

        [$exit, $printed] = self::load($file, '2027-01-01');
        $dry = self::ran('app:whatsapp-rates:load', ['file' => $file, 'effective-date' => '2027-01-01', '--dry-run' => true]);

        self::assertStringContainsString($file . ' is not valid JSON.', $printed);
        self::assertSame([false, false, false], [Str\contains($printed, 'decode.php'), Str\contains($printed, 'Syntax error'), Str\contains($printed, 'Usage')]);
        self::assertSame([1, [$exit, $printed], 0, null], [$exit, $dry, self::cards(), self::audited()]);
    }

    #[Test]
    #[TestWith([[]])]
    #[TestWith(['cards'])]
    public function jsonThatHoldsNoCardIsRefusedAsBefore(mixed $card): void
    {
        [$exit, $printed] = self::load(self::cardFile($card), '2027-01-01');

        self::assertStringContainsString('The file has no list of markets.', $printed);
        self::assertSame([1, 0], [$exit, self::cards()]);
    }

    #[Test]
    public function aPathWithNoFileIsRefusedAsBefore(): void
    {
        [$exit, $printed] = self::load('/nonexistent/rate-card.json', '2027-01-01');

        self::assertStringContainsString('/nonexistent/rate-card.json', $printed);
        self::assertSame([false, false], [Str\contains($printed, 'Usage'), Str\contains($printed, 'File.php')]);
        self::assertSame([1, 0, null], [$exit, self::cards(), self::audited()]);
    }

    #[Test]
    public function aSecondCardOfOneDateIsRefusedAndItsDryRunSaysTheSame(): void
    {
        self::putStandIn();

        [$exit, $printed] = self::load(self::cardAt(2), '2026-10-01');
        $dry = self::ran('app:whatsapp-rates:load', ['file' => self::STAND_IN, 'effective-date' => '2026-10-01', '--dry-run' => true]);

        self::assertStringContainsString('A card is already effective on 2026-10-01.', $printed);
        self::assertSame([1, [$exit, $printed], 1, null], [$exit, $dry, self::cards(), self::audited()]);
    }

    #[Test]
    #[TestWith(['2027-02-30'])]
    #[TestWith(['1 Jan 2027'])]
    #[TestWith([''])]
    public function aDateThatIsNotOneIsRefused(string $date): void
    {
        [$exit, $printed] = self::load(self::STAND_IN, $date);

        self::assertStringContainsString('"' . $date . '" is not a date written as 2027-01-01.', $printed);
        self::assertSame([1, 0], [$exit, self::cards()]);
    }

    #[Test]
    #[TestWith(['', 'Why', 'Name the member of staff doing this.'])]
    #[TestWith(['Ada at Soirely', ' ', 'Say why, as the audit trail records it.'])]
    public function aLoadNobodySignsOrExplainsIsRefused(string $agent, string $note, string $why): void
    {
        [$exit, $printed] = self::ran('app:whatsapp-rates:load', ['file' => self::STAND_IN, 'effective-date' => '2027-01-01', '--agent' => $agent, '--note' => $note]);

        self::assertStringContainsString($why, $printed);
        self::assertSame([1, 0], [$exit, self::cards()]);
    }

    #[Test]
    public function aCardNotYetInForceIsWithdrawnAndAudited(): void
    {
        self::load(self::STAND_IN, '2027-01-01');

        [$exit, $printed] = self::withdraw('2027-01-01');

        self::assertStringContainsString('is withdrawn', $printed);
        self::assertSame([0, 0], [$exit, self::cards()]);
        self::assertSame(['whatsapp_rate_card.withdrawn', 'Ada at Soirely', ['effectiveOn' => ['2027-01-01', null], 'reason' => [null, 'A wrong price']]], self::audited());
    }

    #[Test]
    #[TestWith(['2027-01-01T00:00:00Z', '2027-01-01'])]
    #[TestWith(['2027-02-01T00:00:00Z', '2027-01-01'])]
    #[TestWith(['2027-02-01T00:00:00Z', '2026-10-01'])]
    public function aCardThatIsOrWasInForceIsNeverWithdrawn(string $now, string $date): void
    {
        self::putStandIn();
        self::load(self::STAND_IN, '2027-01-01');
        self::mockTime(new DateTimeImmutable($now));

        [$exit, $printed] = self::withdraw($date);

        self::assertStringContainsString('The card effective ' . $date . ' is in force or has been, so it cannot be withdrawn.', $printed);
        self::assertSame([1, 2], [$exit, self::cards()]);
    }

    #[Test]
    public function withdrawingACardNobodyLoadedIsRefused(): void
    {
        [$exit, $printed] = self::withdraw('2027-01-01');

        self::assertStringContainsString('No card is effective on 2027-01-01.', $printed);
        self::assertSame(1, $exit);
    }

    #[Test]
    public function theStandInIsPutOnceAndSaysItIsNotMetas(): void
    {
        self::putStandIn();
        self::putStandIn();

        $card = self::service(Connection::class)->fetchAllAssociative('SELECT effective_on, applies_from, note FROM whatsapp_rate_cards');

        self::assertSame([['effective_on' => '2026-10-01', 'applies_from' => '2026-10-01 00:00:00', 'note' => "A stand-in for the local and QA stacks. This is not Meta's card."]], $card);
    }

    #[Test]
    public function aLoadedCardIsNeverEdited(): void
    {
        self::putStandIn();

        $this->expectException(DriverException::class);
        $this->expectExceptionMessage('A WhatsApp rate card is never edited');

        self::service(Connection::class)->executeStatement("UPDATE whatsapp_rate_cards SET note = 'Meta''s own'");
    }

    private static function cards(): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM whatsapp_rate_cards'));
    }

    /** @return array{int, string} */
    private static function withdraw(string $date): array
    {
        return self::ran('app:whatsapp-rates:withdraw', ['effective-date' => $date, '--agent' => 'Ada at Soirely', '--reason' => 'A wrong price']);
    }

    /** @return ?array{string, string, array<string, mixed>} the newest entry on a card: what was done, by whom, and its fields */
    private static function audited(): ?array
    {
        $row = self::service(Connection::class)->fetchAssociative("SELECT action, actor_label, changes FROM audit_entries WHERE subject_type = 'WhatsAppRateCard' ORDER BY id DESC LIMIT 1");

        if (false === $row) {
            return null;
        }

        $row = Type\shape(['action' => Type\string(), 'actor_label' => Type\string(), 'changes' => Type\string()])->coerce($row);

        return [$row['action'], $row['actor_label'], self::inOrder(Json\typed($row['changes'], Type\dict(Type\string(), Type\mixed())))];
    }

    /**
     * jsonb keeps its keys by length, not as written.
     *
     * @param array<string, mixed> $changes
     *
     * @return array<string, mixed>
     */
    private static function inOrder(array $changes): array
    {
        $ordered = [];

        foreach (['effectiveOn', 'appliesFrom', 'note', 'reason'] as $field) {
            if (Iter\contains_key($changes, $field)) {
                $ordered[$field] = $changes[$field];
            }
        }

        return $ordered;
    }
}
