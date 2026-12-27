<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Guest\Export\CsvFile;
use App\Domain\Guest\Headcount\HeadcountCalculator;
use App\Domain\Guest\TheirData\GuestErasures;
use App\Domain\Guest\TheirData\Model\RequestStart;
use App\Domain\Guest\TheirData\TheirDataExports;
use App\Domain\Messaging\GuestMessages\GuestEmailUnsubscribe;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\AssistantInteraction;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\KitchenCopy;
use App\Entity\MealAnswer;
use App\Entity\Membership;
use App\Entity\MenuCourse;
use App\Entity\MenuDish;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\SeatAssignment;
use App\Entity\SeatingPlan;
use App\Entity\SeatingTable;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\EventRole;
use App\Enum\GuestChannel;
use App\Enum\GuestSuppressionReason;
use App\Enum\MealAnswerKind;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Enum\TableShape;
use App\Locale\NameNormaliser;
use App\Storage\ObjectStore;
use App\Tests\ApiTestCase;
use App\Tests\Double\S3ClientFailingOnCue;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use AsyncAws\Core\Configuration;
use DateTimeImmutable;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\File;
use Psl\Filesystem;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;
use ZipArchive;

final class TheirDataTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string ADAEZE = 'Chief Mrs Adaeze Okonkwo-Williams';

    private const string EMAIL = 'adaeze@example.com';

    private const string MOBILE = '+2348031234567';

    private const array AGREEMENT_COLUMNS = ['guest_id', 'recorded_at', 'source', 'how', 'label', 'line', 'language'];

    private User $owner;

    private Organisation $organisation;

    private string $wedding;

    private string $party;

    private S3ClientFailingOnCue $s3;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        $env = static fn (string $name): string => Type\string()->coerce($_SERVER[$name]);
        $this->s3 = new S3ClientFailingOnCue(Configuration::create([
            'endpoint' => $env('STORAGE_ENDPOINT'),
            'region' => $env('STORAGE_REGION'),
            'accessKeyId' => $env('STORAGE_KEY'),
            'accessKeySecret' => $env('STORAGE_SECRET'),
            'pathStyleEndpoint' => 'true',
        ]));
        self::getContainer()->set(ObjectStore::class, new ObjectStore($this->s3, $env('STORAGE_BUCKET_PRIVATE'), $env('STORAGE_BUCKET_PUBLIC'), $env('STORAGE_PUBLIC_ENDPOINT')));
        self::mockTime(new DateTimeImmutable('2026-11-05T14:20:07+00:00'));
        $this->owner = $this->account('owner@ire.events');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->wedding = $this->live("Amara & Tobi's wedding");
        $this->party = $this->live("Kemi's 40th");
    }

    #[Test]
    public function theDetailsCoverTheGuestTheirCompanionsAndEachGuestWithTheSameEmailOrMobileOneStepOnly(): void
    {
        $adaeze = $this->add($this->wedding, self::ADAEZE, self::EMAIL, '0803 123 4567', ['Obi Okonkwo']);
        $byEmail = $this->add($this->party, 'Adaeze O.', 'ADAEZE@example.com', null);
        $byMobile = $this->add($this->party, 'Mrs Williams', 'other@example.com', '0803 123 4567');
        $this->add($this->party, 'Shares the second address', 'other@example.com', null);
        $this->add($this->party, self::ADAEZE, null, null);

        $page = $this->page('guest', $adaeze);

        self::assertSame(200, $this->statusCode(), Json\encode($page));
        $records = $this->records($page);
        self::assertSame([self::ADAEZE, 'Obi Okonkwo', 'Adaeze O.', 'Mrs Williams'], Vec\map($records, static fn (array $record): mixed => $record['name']));
        self::assertSame([null, null, 'email', 'mobile'], Vec\map($records, static fn (array $record): mixed => $record['match']));
        self::assertSame([$byEmail, $byMobile], Vec\map(Vec\slice($records, 2), static fn (array $record): mixed => $record['id']));
        self::assertSame(self::ADAEZE, $records[1]['companionOf']);
        self::assertSame(2, $page['events']);
    }

    #[Test]
    public function aFindFromDataAndControlGivesTheSetTheDetailsGive(): void
    {
        $adaeze = $this->add($this->wedding, self::ADAEZE, self::EMAIL, '0803 123 4567', ['Obi Okonkwo']);
        $this->add($this->party, 'Adaeze O.', self::EMAIL, null);
        $fromDetails = $this->ids($this->page('guest', $adaeze));

        self::assertSame(Vec\sort($fromDetails), Vec\sort($this->ids($this->page('contact', ' Adaeze@Example.com '))));
        self::assertSame(Vec\sort(Vec\slice($fromDetails, 0, 2)), Vec\sort($this->ids($this->page('contact', '+234 803 123 4567'))));
    }

    #[Test]
    public function aRequestFromACompanionCoversThatCompanionOnly(): void
    {
        $adaeze = $this->add($this->wedding, self::ADAEZE, self::EMAIL, null, ['Obi Okonkwo']);
        $obi = $this->records($this->page('guest', $adaeze))[1]['id'];

        self::assertSame([$obi], $this->ids($this->page('guest', Type\string()->coerce($obi))));
    }

    #[Test]
    public function aGuestWithNoContactCoversOnlyThemselvesAndANameNeverMatches(): void
    {
        $alone = $this->add($this->wedding, self::ADAEZE, null, null);
        $this->add($this->party, self::ADAEZE, null, null);

        self::assertSame([$alone], $this->ids($this->page('guest', $alone)));
    }

    #[Test]
    public function aRecordOnADeletedEventInsideItsRestoreWindowIsCoveredAndSaysSo(): void
    {
        $adaeze = $this->add($this->wedding, self::ADAEZE, self::EMAIL, null);
        $this->add($this->party, 'Adaeze O.', self::EMAIL, null);
        self::service(Connection::class)->executeStatement('UPDATE events SET deleted_at = :now WHERE id = :id', ['now' => '2026-11-05 10:00:00', 'id' => $this->party]);

        $records = $this->records($this->page('guest', $adaeze));

        self::assertSame([false, true], Vec\map($records, static fn (array $record): mixed => $record['deletedEvent']));
    }

    /** @return iterable<string, array{string, string}> */
    public static function entries(): iterable
    {
        yield 'blank' => ['  ', 'contact_required'];
        yield 'neither' => ['adaeze at home', 'contact_invalid'];
        yield 'a number with no country code' => ['0803 123 4567', 'contact_invalid'];
    }

    #[Test]
    #[DataProvider('entries')]
    public function aBlankOrMalformedFindIsRefusedBeforeAnythingIsLookedUp(string $entry, string $code): void
    {
        $this->page('contact', $entry);

        self::assertSame(422, $this->statusCode());
        self::assertSame($code, $this->code());
    }

    #[Test]
    public function aFindWithNoMatchFindsNoRecord(): void
    {
        $this->add($this->wedding, self::ADAEZE, self::EMAIL, null);

        self::assertSame([], $this->ids($this->page('contact', 'nobody@example.com')));
    }

    #[Test]
    public function aMemberIsRefusedEveryActionEvenAsTheEventsLead(): void
    {
        $adaeze = $this->add($this->wedding, self::ADAEZE, self::EMAIL, null);
        $lead = $this->member('lead@ire.events', SeededRole::Member, EventRole::Lead);

        foreach ([['GET', $this->path() . '?guest=' . $adaeze], ['GET', $this->path() . '?contact=' . self::EMAIL], ['POST', $this->path() . '/exports'], ['POST', $this->path() . '/erasures']] as [$method, $path]) {
            $this->as($lead, $method, $path, 'POST' === $method ? ['guest' => $adaeze, 'records' => [$adaeze]] : null);
            self::assertSame(403, $this->statusCode(), $method . ' ' . $path);
            self::assertSame('permission_required', $this->code());
        }
    }

    #[Test]
    public function anotherOrganisationsGuestAndNoGuestAnswerTheSame404(): void
    {
        $theirs = self::service(OrganisationFounder::class)->found($this->account('owner@elsewhere.events'), 'Elsewhere', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $theirEvent = Uuid::v7()->toRfc4122();
        $elsewhere = $this->add($this->party, self::ADAEZE, self::EMAIL, null);
        self::service(Connection::class)->executeStatement('UPDATE events SET organisation_id = :theirs WHERE id = :id', ['theirs' => $theirs->getId()->toRfc4122(), 'id' => $this->party]);

        $this->page('guest', $elsewhere);
        $other = $this->problem();
        self::assertSame(404, $this->statusCode());
        $this->page('guest', $theirEvent);
        self::assertSame(404, $this->statusCode());
        self::assertSame($other, $this->problem());
    }

    #[Test]
    public function aCoveredSetChangedSinceItWasShownIsRefusedWithNothingRun(): void
    {
        $adaeze = $this->add($this->wedding, self::ADAEZE, self::EMAIL, null);
        $shown = $this->ids($this->page('guest', $adaeze));
        $added = $this->add($this->party, 'Adaeze O.', self::EMAIL, null);

        foreach (['exports', 'erasures'] as $action) {
            $body = $this->as($this->owner, 'POST', $this->path() . '/' . $action, ['guest' => $adaeze, 'records' => $shown]);

            self::assertSame(409, $this->statusCode(), $action);
            self::assertSame('covered_records_changed', $this->code());
            self::assertSame([$adaeze, $added], $this->ids(Type\dict(Type\string(), Type\mixed())->coerce($body['page'] ?? null)));
        }

        self::assertSame(0, $this->rows('guest_data_exports'));
        self::assertSame(0, $this->rows('guest_erasures'));
        self::assertSame(0, $this->rows('guests WHERE erased_at IS NOT NULL'));
    }

    #[Test]
    public function anExportHoldsEveryCoveredRecordInJsonAndCsvWithTimesInUtc(): void
    {
        $adaeze = $this->add($this->wedding, self::ADAEZE, self::EMAIL, '0803 123 4567', ['Obi Okonkwo'], ['allergies' => ['peanuts'], 'note' => 'Sits near the door']);
        $this->add($this->party, 'Adaeze O.', self::EMAIL, null);
        $this->add($this->party, 'Not covered', 'someone@example.com', null);

        self::em()->getConnection()->executeStatement("INSERT INTO whatsapp_identities (portfolio, user_id, number, verified_sent_at) VALUES ('portfolio:soirely', 'NG.13491208655302741918', ?, NOW())", [self::MOBILE]);

        $export = $this->exportOf($this->ask($adaeze));
        self::assertSame('ready', $export['state']);
        $zip = $this->download($this->owner, Type\string()->coerce($export['id']));

        self::assertSame(200, $this->statusCode());
        $json = Type\shape(['exportedAt' => Type\string(), 'guests' => Type\vec(Type\dict(Type\string(), Type\mixed()))], true)->coerce(Json\decode($zip['their-data.json'] ?? ''));
        self::assertSame('2026-11-05T14:20:07Z', $json['exportedAt']);
        self::assertSame(Vec\sort([self::ADAEZE, 'Obi Okonkwo', 'Adaeze O.']), Vec\sort(Vec\map($json['guests'], static fn (array $guest): string => Type\string()->coerce($guest['full_name']))));
        self::assertContains(self::MOBILE, Vec\map($json['guests'], static fn (array $guest): mixed => $guest['mobile']));
        self::assertMatchesRegularExpression('/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/', Type\string()->coerce($json['guests'][0]['added_at']));
        self::assertStringContainsString(self::ADAEZE, $zip['guests.csv'] ?? '');
        self::assertStringContainsString(self::MOBILE . ',NG.13491208655302741918,', $zip['guests.csv'] ?? '');
        self::assertContains('NG.13491208655302741918', Vec\map($json['guests'], static fn (array $guest): mixed => $guest['whatsapp_id']));
        self::assertStringNotContainsString('Not covered', $zip['guests.csv'] ?? '');
        self::assertStringContainsString('Sits near the door', $zip['guests.csv'] ?? '');
        self::assertStringContainsString($adaeze . ',allergen,peanuts', $zip['needs.csv'] ?? '');
        self::assertArrayHasKey('messages.csv', $zip);
        self::assertArrayHasKey('opt_outs.csv', $zip);
    }

    #[Test]
    public function anExportHoldsEachWhatsAppAgreementOfTheCoveredGuestsEvenAfterAnOptOut(): void
    {
        $adaeze = $this->add($this->wedding, self::ADAEZE, self::EMAIL, '0803 123 4567');
        $this->agreement($adaeze, '2026-09-01 08:00:00', 'checkAndSend', null, 'WhatsApp me, please', 'Ìrè Events may write, "now and then"', 'en');
        $this->agreement($adaeze, '2026-10-01 09:30:00', 'host', 'inWriting');
        self::service(GuestSuppressions::class)->suppress($this->organisation->getId(), GuestChannel::WhatsApp, self::MOBILE, GuestSuppressionReason::OptedOut);

        $zip = $this->archive($adaeze);

        self::assertSame([
            ['guest_id' => $adaeze, 'recorded_at' => '2026-09-01T08:00:00Z', 'source' => 'checkAndSend', 'how' => null, 'label' => 'WhatsApp me, please', 'line' => 'Ìrè Events may write, "now and then"', 'language' => 'en'],
            ['guest_id' => $adaeze, 'recorded_at' => '2026-10-01T09:30:00Z', 'source' => 'host', 'how' => 'inWriting', 'label' => null, 'line' => null, 'language' => null],
        ], $this->agreements($zip));
        self::assertSame(CsvFile::of([
            self::AGREEMENT_COLUMNS,
            [$adaeze, '2026-09-01T08:00:00Z', 'checkAndSend', '', 'WhatsApp me, please', 'Ìrè Events may write, "now and then"', 'en'],
            [$adaeze, '2026-10-01T09:30:00Z', 'host', 'inWriting', '', '', ''],
        ]), $zip['whatsapp_consents.csv'] ?? null);
        self::assertStringContainsString("whatsapp,'" . self::MOBILE . ',', $zip['opt_outs.csv'] ?? '');
    }

    #[Test]
    public function anAgreementOnASharedNumberIsExportedOnlyWhileItsOwnGuestIsCovered(): void
    {
        $adaeze = $this->add($this->wedding, self::ADAEZE, self::EMAIL, '0803 123 4567');
        $bisi = $this->add($this->party, 'Bisi Adewale', 'bisi@example.com', '0803 123 4567');
        $this->agreement($adaeze, '2026-09-01 08:00:00', 'host', 'inPerson');
        $this->agreement($bisi, '2026-09-02 08:00:00', 'host', 'byPhone');

        self::assertSame([$adaeze, $bisi], $this->agreementGuests($this->archive($adaeze)));

        self::service(Connection::class)->executeStatement("UPDATE guests SET mobile = '+2348099999999' WHERE id = :id", ['id' => $bisi]);

        self::assertSame([$adaeze], $this->agreementGuests($this->archive($adaeze)));
    }

    #[Test]
    public function aMatchingNumberElsewhereOrOnADetachedAgreementExportsNoRow(): void
    {
        $founder = $this->account('other@example.com');
        $other = self::service(OrganisationFounder::class)->found($founder, 'Elsewhere', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $removed = $this->add($this->wedding, self::ADAEZE, self::EMAIL, '0803 123 4567');
        $this->agreement($removed, '2026-09-01 08:00:00', 'host', 'inPerson');
        self::service(Connection::class)->executeStatement('DELETE FROM guests WHERE id = :id', ['id' => $removed]);
        $again = $this->add($this->wedding, self::ADAEZE, self::EMAIL, '0803 123 4567');
        $this->agreement($again, '2026-09-02 08:00:00', 'host', 'inPerson', organisation: $other);
        self::assertSame(1, $this->rows('guest_whatsapp_consents WHERE guest_id IS NULL'));

        $zip = $this->archive($again);

        self::assertSame([], $this->agreements($zip));
        self::assertSame(CsvFile::of([self::AGREEMENT_COLUMNS]), $zip['whatsapp_consents.csv'] ?? null);
    }

    #[Test]
    public function theLinkWorksOnceForTheAskerOnlyWhileTheyAreStillAnOwnerOrAnAdmin(): void
    {
        $adaeze = $this->add($this->wedding, self::ADAEZE, self::EMAIL, null);
        $admin = $this->member('admin@ire.events', SeededRole::Admin, null);
        $id = Type\string()->coerce($this->exportOf($this->ask($adaeze))['id']);

        $this->download($admin, $id);
        self::assertSame(404, $this->statusCode());
        self::assertNull($this->page('guest', $adaeze, $admin)['export']);

        $this->download($this->owner, $id);
        self::assertSame(200, $this->statusCode());
        $this->download($this->owner, $id);
        self::assertSame(410, $this->statusCode());
        self::service(TheirDataExports::class)->prepareDue();
        $this->download($this->owner, $id);
        self::assertSame(410, $this->statusCode(), 'and still used once its file is cleaned up');
        self::assertSame('used', $this->exportOf($this->page('guest', $adaeze))['state']);
        self::assertSame(0, $this->rows('guest_data_exports WHERE archive_key IS NOT NULL AND ended_at IS NULL AND downloaded_at IS NULL'));

        $askedByAdmin = Type\string()->coerce($this->exportOf($this->ask($adaeze, $admin))['id']);
        self::service(Connection::class)->executeStatement("UPDATE memberships SET role_id = (SELECT id FROM roles WHERE organisation_id = :org AND seeded_as = 'member') WHERE user_id = :user", ['org' => $this->organisation->getId()->toRfc4122(), 'user' => $admin->getId()->toRfc4122()]);
        $this->download($admin, $askedByAdmin);
        self::assertNotSame(200, $this->statusCode());
    }

    #[Test]
    public function aStoreThatFailsIsAnErrorAndLeavesTheLinkUsable(): void
    {
        $adaeze = $this->add($this->wedding, self::ADAEZE, self::EMAIL, null);
        $id = Type\string()->coerce($this->exportOf($this->ask($adaeze))['id']);

        $this->s3->unreachable = true;
        $this->download($this->owner, $id);
        self::assertSame(503, $this->statusCode());

        $this->s3->unreachable = false;
        self::assertNotSame([], $this->download($this->owner, $id));
    }

    #[Test]
    public function aLinkPastItsTwentyFourHoursDownloadsNothingAndItsFileIsDeleted(): void
    {
        $adaeze = $this->add($this->wedding, self::ADAEZE, self::EMAIL, null);
        $id = Type\string()->coerce($this->exportOf($this->ask($adaeze))['id']);

        self::mockTime(new DateTimeImmutable('2026-11-06T14:20:08+00:00'));
        $this->download($this->owner, $id);

        self::assertSame(410, $this->statusCode());
        self::service(TheirDataExports::class)->prepareDue();
        $this->download($this->owner, $id);
        self::assertSame(410, $this->statusCode(), 'and still expired once its file is cleaned up');
        self::assertSame('expired', $this->exportOf($this->page('guest', $adaeze))['state']);
    }

    #[Test]
    public function anErasureTakesTheirNamesAndContactsFromEveryCoveredEventAndKeepsWhatHappened(): void
    {
        $adaeze = $this->add($this->wedding, self::ADAEZE, self::EMAIL, '0803 123 4567', ['Obi Okonkwo'], key: 'their-data-add');
        $kemi = $this->add($this->party, 'Adaeze O.', self::EMAIL, null);
        $other = $this->add($this->party, 'Bisi Adewale', 'bisi@example.com', null);
        $retryData = self::service(Connection::class)->fetchAssociative('SELECT add_key, add_fingerprint FROM guests WHERE id = :id', ['id' => $adaeze]) ?: self::fail('no guest');
        self::assertSame('their-data-add', $retryData['add_key']);
        self::assertNotNull($retryData['add_fingerprint']);
        $token = $this->token($this->wedding, $adaeze);
        $this->reply($token, 'coming');
        $delivery = $this->delivery($adaeze, self::EMAIL);
        $otherDelivery = $this->delivery($other, 'bisi@example.com');
        $preparing = Type\string()->coerce($this->exportOf($this->ask($adaeze))['id']);

        $page = $this->as($this->owner, 'POST', $this->path() . '/erasures', ['guest' => $adaeze, 'records' => $this->ids($this->page('guest', $adaeze))]);

        self::assertSame(202, $this->statusCode(), Json\encode($page));
        self::assertSame([false, true, '2026-11-05T14:20:07+00:00'], [$page['erased'] ?? null, $page['erasing'] ?? null, $page['erasedAt'] ?? null]);
        self::assertSame([self::ADAEZE, 'Obi Okonkwo', 'Adaeze O.'], Vec\map($this->records($page), static fn (array $record): mixed => $record['name']));
        $after = $this->page('guest', $adaeze);
        self::assertSame([true, false, '2026-11-05T14:20:07+00:00', []], [$after['erased'] ?? null, $after['erasing'] ?? null, $after['erasedAt'] ?? null, $after['records'] ?? null]);
        $erased = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce(self::service(Connection::class)->fetchAllAssociative('SELECT full_name, email, mobile, link_token, erased_at, reply, add_key, add_fingerprint FROM guests WHERE id IN (:ids) OR host_id = :host', ['ids' => [$adaeze, $kemi], 'host' => $adaeze], ['ids' => ArrayParameterType::STRING]));
        self::assertCount(3, $erased);

        foreach ($erased as $row) {
            self::assertNull($row['full_name']);
            self::assertNull($row['email']);
            self::assertNull($row['mobile']);
            self::assertNull($row['link_token']);
            self::assertNull($row['add_key']);
            self::assertNull($row['add_fingerprint']);
            self::assertNotNull($row['erased_at']);
        }

        self::assertContains('coming', Vec\map($erased, static fn (array $row): mixed => $row['reply']));
        self::assertSame([null, 'sent'], $this->deliveryRow($delivery));
        self::assertSame(['bisi@example.com', 'sent'], $this->deliveryRow($otherDelivery));
        self::assertSame('Bisi Adewale', $this->details($this->party, $other)['fullName'] ?? null);
        $details = $this->details($this->wedding, $adaeze);
        self::assertSame('2026-11-05T14:20:07+00:00', $details['erasedAt'] ?? null);
        self::assertNull($this->details($this->party, $other)['erasedAt'] ?? null);
        self::assertSame(['Erased guest', ['Erased guest']], [$details['fullName'] ?? null, Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($details['companions'] ?? null), static fn (array $companion): mixed => $companion['fullName'] ?? null)]);
        $listed = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', '/api/events/' . $this->party . '/guests')['guests'] ?? null);
        self::assertSame(['Erased guest', 'Bisi Adewale'], Vec\map($listed, static fn (array $guest): mixed => $guest['fullName'] ?? null));
        $this->open($token);
        self::assertNotSame(200, $this->statusCode());
        $this->download($this->owner, $preparing);
        self::assertNotSame(200, $this->statusCode());
        self::assertSame(1, $this->rows('guest_erasures WHERE finished_at IS NOT NULL'));
        self::assertSame([], self::service(Connection::class)->fetchFirstColumn("SELECT id FROM audit_entries WHERE CAST(changes AS TEXT) ILIKE '%adaeze%' OR target ILIKE '%adaeze%'"));
        self::assertSame(1, $this->rows("audit_entries WHERE action = '" . GuestErasures::ERASED . "'"));
    }

    #[Test]
    public function erasingOnlyACompanionAlsoClearsTheHostsAddFingerprint(): void
    {
        $host = $this->add($this->wedding, self::ADAEZE, self::EMAIL, null, ['Obi Okonkwo'], key: 'with-companion');
        $connection = self::service(Connection::class);
        $companion = Type\string()->coerce($connection->fetchOne('SELECT id FROM guests WHERE host_id = :host', ['host' => $host]));

        $this->as($this->owner, 'POST', $this->path() . '/erasures', ['guest' => $companion, 'records' => $this->ids($this->page('guest', $companion))]);
        self::assertSame(202, $this->statusCode());
        self::assertSame(['full_name' => self::ADAEZE, 'add_key' => null, 'add_fingerprint' => null], $connection->fetchAssociative('SELECT full_name, add_key, add_fingerprint FROM guests WHERE id = :id', ['id' => $host]));
    }

    #[Test]
    public function anErasureTakesTheirNeedsTheAssistantsTextAndTheKitchensNamesAndKeepsSeatMealArrivalCountsAndOptOut(): void
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $this->wedding . '/guests', [
            'fullName' => self::ADAEZE,
            'email' => self::EMAIL,
            'needs' => ['allergies' => ['peanuts', 'other'], 'diet' => ['halal'], 'otherAllergy' => 'Kiwi', 'note' => 'Sits near the door'],
            'companions' => [['fullName' => 'Obi Okonkwo', 'needs' => ['access' => ['other'], 'otherAccess' => 'A chair by the door']]],
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $adaeze = Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
        $other = $this->add($this->wedding, 'Bisi Adewale', 'bisi@example.com', null);
        $funeral = $this->live("Baba's funeral");
        $this->reply($this->token($this->wedding, $adaeze), 'coming');
        $optOut = self::service(GuestEmailUnsubscribe::class)->token(Uuid::fromString($adaeze), $this->organisation->getId());
        $this->anonymous('PUT', '/api/your-messages', ['token' => $optOut, 'channel' => 'email', 'on' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::service(Connection::class)->executeStatement('UPDATE guests SET arrived_at = :at WHERE id = :id', ['at' => '2026-11-05 13:00:00', 'id' => $adaeze]);
        $this->seatAndFeed($adaeze);
        $copy = $this->kitchenCopy($adaeze, $other);
        $covered = $this->turn($this->wedding);
        $elsewhere = $this->turn($funeral);
        $counts = $this->counts($this->wedding);
        $obi = Type\string()->coerce($this->records($this->page('guest', $adaeze))[1]['id']);

        $this->as($this->owner, 'POST', $this->path() . '/erasures', ['guest' => $adaeze, 'records' => $this->ids($this->page('guest', $adaeze))]);

        self::assertSame(202, $this->statusCode(), Json\encode($this->last()));
        $connection = self::service(Connection::class);
        $ids = ['ids' => [$adaeze, $obi]];
        self::assertSame(0, $this->rows("guest_needs WHERE guest_id IN ('" . $adaeze . "', '" . $obi . "')"));
        self::assertSame([[null, null, null, null], [null, null, null, null]], Vec\map(
            $connection->fetchAllAssociative('SELECT other_allergy, other_diet, other_access, needs_note FROM guests WHERE id IN (:ids)', $ids, ['ids' => ArrayParameterType::STRING]),
            static fn (array $row): array => Vec\values($row),
        ));
        self::assertSame(['coming', '2026-11-05 13:00:00'], Vec\values(Type\dict(Type\string(), Type\mixed())->coerce($connection->fetchAssociative('SELECT reply, arrived_at FROM guests WHERE id = :id', ['id' => $adaeze]))));
        self::assertSame(1, $this->rows("seat_assignments WHERE guest_id = '" . $adaeze . "'"));
        self::assertSame(1, $this->rows("meal_answers WHERE guest_id = '" . $adaeze . "'"));
        self::assertSame($counts, $this->counts($this->wedding));
        self::assertSame([null, null, null, null], $this->turnText($covered));
        self::assertSame(['system', 'Is Adaeze seated?', 'Guest: Adaeze', 'At table 4.'], $this->turnText($elsewhere));
        $sheet = Type\string()->coerce($connection->fetchOne('SELECT sheet::text FROM kitchen_copies WHERE id = :id', ['id' => $copy]));
        self::assertStringNotContainsString($adaeze, $sheet);
        self::assertStringNotContainsString(self::ADAEZE, $sheet);
        self::assertStringContainsString('Bisi Adewale', $sheet);
        $suppressions = $connection->fetchAllAssociative('SELECT channel, reason FROM guest_suppressions');
        self::assertSame([['channel' => 'email', 'reason' => 'unsubscribed']], $suppressions);
        self::assertStringNotContainsString('adaeze', Json\encode($connection->fetchAllAssociative('SELECT * FROM guest_suppressions')));
        $messages = $this->anonymous('POST', '/api/your-messages', ['token' => $optOut]);
        self::assertSame(200, $this->statusCode(), Json\encode($messages));
        self::assertSame([false, false, false], Vec\map(
            Vec\values(Type\shape(['channels' => Type\dict(Type\string(), Type\shape(['onRecord' => Type\bool()], true))], true)->coerce($messages)['channels']),
            static fn (array $channel): bool => $channel['onRecord'],
        ));
    }

    #[Test]
    public function anErasureStartedFromTheirAddressReadsErasingOverItsRecordsUntilItHasRun(): void
    {
        $this->add($this->wedding, self::ADAEZE, self::EMAIL, null, ['Obi Okonkwo']);
        $records = $this->ids($this->page('contact', self::EMAIL));

        $page = $this->as($this->owner, 'POST', $this->path() . '/erasures', ['contact' => self::EMAIL, 'records' => $records]);

        self::assertSame(202, $this->statusCode(), Json\encode($page));
        self::assertSame([false, true, '2026-11-05T14:20:07+00:00'], [$page['erased'] ?? null, $page['erasing'] ?? null, $page['erasedAt'] ?? null]);
        self::assertSame($records, $this->ids($page));
        $after = $this->page('contact', self::EMAIL);
        self::assertSame([false, false, []], [$after['erased'] ?? null, $after['erasing'] ?? null, $after['records'] ?? null]);
    }

    #[Test]
    public function anErasedGuestCanBeNeitherChangedNorExportedNorErasedAgain(): void
    {
        $adaeze = $this->add($this->wedding, self::ADAEZE, self::EMAIL, null);
        $records = $this->ids($this->page('guest', $adaeze));
        $this->as($this->owner, 'POST', $this->path() . '/erasures', ['guest' => $adaeze, 'records' => $records]);
        self::assertSame(202, $this->statusCode(), Json\encode($this->last()));

        foreach (['exports', 'erasures'] as $action) {
            $this->as($this->owner, 'POST', $this->path() . '/' . $action, ['guest' => $adaeze, 'records' => $records]);
            self::assertSame(409, $this->statusCode(), $action);
            self::assertSame('guest_erased', $this->code());
        }

        $version = Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT version FROM guests WHERE id = :id', ['id' => $adaeze]));
        $this->client->request('PUT', '/api/events/' . $this->wedding . '/guests/' . $adaeze, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create(self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user')),
            'HTTP_IF_MATCH' => '"' . $version . '"',
        ], content: Json\encode(['fullName' => 'Back again', 'email' => '', 'mobile' => ['countryCode' => 'NG', 'number' => ''], 'companions' => []]));
        self::assertSame(409, $this->statusCode());
        self::assertSame('guest_erased', $this->code());
    }

    #[Test]
    public function editingAnInvitationKeepsAnErasedPlaceEvenWhenAnotherPlaceIsRemoved(): void
    {
        $holder = $this->add($this->wedding, self::ADAEZE, self::EMAIL, null, ['Obi Okonkwo', 'Bisi Adewale']);
        $places = Type\vec(Type\shape(['id' => Type\string()], true))->coerce($this->details($this->wedding, $holder)['companions'] ?? null);
        $erased = $places[1]['id'];
        $path = '/api/events/' . $this->wedding . '/guests/' . $holder;
        $tag = $this->client->getResponse()->headers->get('ETag');
        self::assertNotNull($tag);

        $this->as($this->owner, 'POST', $this->path() . '/erasures', ['guest' => $erased, 'records' => $this->ids($this->page('guest', $erased))]);
        self::assertSame(202, $this->statusCode(), Json\encode($this->last()));

        $headers = [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create(self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user')),
            'HTTP_IF_MATCH' => $tag,
        ];
        $this->client->request('PUT', $path, server: $headers, content: Json\encode([
            'fullName' => 'Adaeze N. Okonkwo',
            'email' => self::EMAIL,
            'companions' => [['id' => $places[0]['id'], 'fullName' => 'Obi Okonkwo']],
            'erasedCompanionIds' => [],
        ]));
        self::assertSame(409, $this->statusCode());
        self::assertSame('guest_erased', $this->code());
        self::assertSame(self::ADAEZE, $this->details($this->wedding, $holder)['fullName'] ?? null);

        $this->client->request('PUT', $path, server: $headers, content: Json\encode([
            'fullName' => 'Adaeze N. Okonkwo',
            'email' => self::EMAIL,
            'companions' => [['id' => $erased]],
            'erasedCompanionIds' => [$erased],
        ]));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $saved = $this->details($this->wedding, $holder);
        $remaining = Type\vec(Type\shape(['id' => Type\string(), 'erased' => Type\bool()], true))->coerce($saved['companions'] ?? null);
        self::assertSame([[$erased, true]], Vec\map($remaining, static fn (array $one): array => [$one['id'], $one['erased']]));
        self::assertSame('Adaeze N. Okonkwo', $saved['fullName'] ?? null);
    }

    #[Test]
    public function anActionOnManyGuestsLeavesAnErasedGuestOutAndStillActsOnTheRest(): void
    {
        $group = Type\shape(['id' => Type\string()], true)->coerce($this->as($this->owner, 'POST', '/api/events/' . $this->wedding . '/guest-groups', ['name' => 'Bride’s family'])['group'] ?? null)['id'];
        $adaeze = $this->add($this->wedding, self::ADAEZE, self::EMAIL, null);
        $bisi = $this->add($this->wedding, 'Bisi Adewale', 'bisi@example.com', null);
        $this->as($this->owner, 'POST', '/api/events/' . $this->wedding . '/guests/group-moves', ['guestIds' => [$adaeze, $bisi], 'group' => ['id' => $group]]);
        $this->as($this->owner, 'POST', $this->path() . '/erasures', ['guest' => $adaeze, 'records' => $this->ids($this->page('guest', $adaeze))]);

        $marked = $this->as($this->owner, 'POST', '/api/events/' . $this->wedding . '/guests/invitations', ['guestIds' => [$adaeze, $bisi], 'how' => 'inPerson']);

        self::assertSame(200, $this->statusCode(), Json\encode($marked));
        self::assertSame([1, 1], [$marked['marked'] ?? null, $marked['gone'] ?? null]);
        self::assertNull($this->details($this->wedding, $adaeze)['invitation'] ?? null);
        self::assertNotNull($this->details($this->wedding, $bisi)['invitation'] ?? null);

        $this->as($this->owner, 'DELETE', '/api/events/' . $this->wedding . '/guest-groups/' . $group);

        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([null, null], [$this->details($this->wedding, $adaeze)['group'] ?? null, $this->details($this->wedding, $bisi)['group'] ?? null]);
    }

    #[Test]
    public function anExportOfACoveredGuestEndsWhenTheErasureIsConfirmedBeforeItHasRun(): void
    {
        $adaeze = $this->add($this->wedding, self::ADAEZE, self::EMAIL, null);
        $id = Type\string()->coerce($this->exportOf($this->ask($adaeze))['id']);
        $shown = $this->ids($this->page('guest', $adaeze));
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');

        $erasure = self::service(GuestErasures::class)->erase($organisation, $owner, RequestStart::guest($adaeze), $shown);

        self::assertFalse($erasure->isFinished());
        self::assertSame(0, $this->rows('guest_data_exports WHERE ended_at IS NULL'));

        $this->download($this->owner, $id);
        self::assertSame(410, $this->statusCode());
    }

    #[Test]
    public function aGuestAddedAfterTheErasureIsNotCovered(): void
    {
        $adaeze = $this->add($this->wedding, self::ADAEZE, self::EMAIL, null);
        $this->as($this->owner, 'POST', $this->path() . '/erasures', ['guest' => $adaeze, 'records' => $this->ids($this->page('guest', $adaeze))]);

        $later = $this->add($this->party, self::ADAEZE, self::EMAIL, null);

        self::assertSame(self::ADAEZE, $this->details($this->party, $later)['fullName'] ?? null);
        self::assertSame(self::EMAIL, $this->details($this->party, $later)['email'] ?? null);
    }

    #[Test]
    public function aRestoreFromBeforeTheErasureLeavesEveryCoveredGuestErased(): void
    {
        $adaeze = $this->add($this->wedding, self::ADAEZE, self::EMAIL, null, ['Obi Okonkwo']);
        $this->as($this->owner, 'POST', $this->path() . '/erasures', ['guest' => $adaeze, 'records' => $this->ids($this->page('guest', $adaeze))]);
        self::service(Connection::class)->executeStatement("UPDATE guests SET full_name = 'Restored name', erased_at = NULL WHERE host_id = :id", ['id' => $adaeze]);
        self::service(Connection::class)->executeStatement("UPDATE guests SET full_name = 'Restored name', email = :email, erased_at = NULL, link_token = 'a-restored-token', check_in_code = 'RESTORED' WHERE id = :id", ['email' => self::EMAIL, 'id' => $adaeze]);

        self::assertSame(0, self::service(GuestErasures::class)->runDue());
        self::assertGreaterThanOrEqual(1, self::service(GuestErasures::class)->replayKept());

        self::assertSame(0, $this->rows("guests WHERE full_name IS NOT NULL AND (id = '" . $adaeze . "' OR host_id = '" . $adaeze . "')"));
        self::assertSame(2, $this->rows("guests WHERE erased_at IS NOT NULL AND (id = '" . $adaeze . "' OR host_id = '" . $adaeze . "')"));
    }

    /** @return iterable<string, array{?string, ?string}> */
    public static function restoredAddData(): iterable
    {
        yield 'key and fingerprint' => ['restored-key', 'restored-fingerprint'];
        yield 'key only' => ['restored-key', null];
        yield 'fingerprint only' => [null, 'restored-fingerprint'];
    }

    #[Test]
    #[DataProvider('restoredAddData')]
    public function replayClearsRestoredAddDataFromAnOtherwiseErasedHost(?string $key, ?string $fingerprint): void
    {
        $host = $this->add($this->wedding, self::ADAEZE, self::EMAIL, null);
        $this->as($this->owner, 'POST', $this->path() . '/erasures', ['guest' => $host, 'records' => $this->ids($this->page('guest', $host))]);
        self::assertSame(202, $this->statusCode());
        $connection = self::service(Connection::class);
        $connection->executeStatement('UPDATE guests SET add_key = :key, add_fingerprint = :fingerprint WHERE id = :id', ['key' => $key, 'fingerprint' => $fingerprint, 'id' => $host]);

        self::service(GuestErasures::class)->replayKept();

        self::assertSame(['add_key' => null, 'add_fingerprint' => null], $connection->fetchAssociative('SELECT add_key, add_fingerprint FROM guests WHERE id = :id', ['id' => $host]));
    }

    #[Test]
    public function replayingACompanionsErasureClearsRestoredHostAddDataAndKeepsTheHost(): void
    {
        $host = $this->add($this->wedding, self::ADAEZE, self::EMAIL, null, ['Obi Okonkwo']);
        $connection = self::service(Connection::class);
        $companion = Type\string()->coerce($connection->fetchOne('SELECT id FROM guests WHERE host_id = :host', ['host' => $host]));
        $this->as($this->owner, 'POST', $this->path() . '/erasures', ['guest' => $companion, 'records' => $this->ids($this->page('guest', $companion))]);
        self::assertSame(202, $this->statusCode());
        $connection->executeStatement("UPDATE guests SET add_key = 'restored-key', add_fingerprint = 'restored-fingerprint' WHERE id = :id", ['id' => $host]);

        self::service(GuestErasures::class)->replayKept();

        self::assertSame(['full_name' => self::ADAEZE, 'add_key' => null, 'add_fingerprint' => null], $connection->fetchAssociative('SELECT full_name, add_key, add_fingerprint FROM guests WHERE id = :id', ['id' => $host]));
    }

    /** @return array<string, mixed> */
    private function page(string $by, string $value, ?User $as = null): array
    {
        return $this->as($as ?? $this->owner, 'GET', $this->path() . '?' . \http_build_query([$by => $value]));
    }

    /** @return array<string, mixed> the page once the export it asked for has been prepared */
    private function ask(string $guest, ?User $as = null): array
    {
        $body = $this->as($as ?? $this->owner, 'POST', $this->path() . '/exports', ['guest' => $guest, 'records' => $this->ids($this->page('guest', $guest, $as))]);
        self::assertSame(202, $this->statusCode(), Json\encode($body));

        return $this->page('guest', $guest, $as);
    }

    /** @return array<string, string> */
    private function archive(string $guest): array
    {
        $zip = $this->download($this->owner, Type\string()->coerce($this->exportOf($this->ask($guest))['id']));
        self::assertSame(200, $this->statusCode());

        return $zip;
    }

    /**
     * @param array<string, string> $zip
     *
     * @return list<array<string, mixed>>
     */
    private function agreements(array $zip): array
    {
        return Type\shape(['whatsapp_consents' => Type\vec(Type\dict(Type\string(), Type\mixed()))], true)->coerce(Json\decode($zip['their-data.json'] ?? ''))['whatsapp_consents'];
    }

    /**
     * @param array<string, string> $zip
     *
     * @return list<mixed>
     */
    private function agreementGuests(array $zip): array
    {
        return Vec\map($this->agreements($zip), static fn (array $row): mixed => $row['guest_id']);
    }

    private function agreement(string $guest, string $at, string $source, ?string $how, ?string $label = null, ?string $line = null, ?string $language = null, ?Organisation $organisation = null): void
    {
        self::service(Connection::class)->insert('guest_whatsapp_consents', [
            'id' => Uuid::v7()->toRfc4122(),
            'organisation_id' => ($organisation ?? $this->organisation)->getId()->toRfc4122(),
            'number_hash' => self::service(GuestSuppressions::class)->hashOf(self::MOBILE),
            'guest_id' => $guest,
            'source' => $source,
            'how' => $how,
            'recorded_by_name' => 'host' === $source ? 'Person' : null,
            'label' => $label,
            'line' => $line,
            'language' => $language,
            'recorded_at' => $at,
        ]);
    }

    /** @return array<string, mixed> */
    private function exportOf(mixed $page): array
    {
        return Type\dict(Type\string(), Type\mixed())->coerce(Type\dict(Type\string(), Type\mixed())->coerce($page)['export'] ?? null);
    }

    /** @return array<string, string> each file in the archive by its name */
    private function download(User $as, string $export): array
    {
        $who = self::em()->find(User::class, $as->getId()) ?? self::fail('no user');
        $this->client->request('POST', $this->path() . '/exports/' . $export . '/download', server: [
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
        ]);

        if (200 !== $this->statusCode()) {
            return [];
        }

        $path = Filesystem\create_temporary_file();
        File\write($path, $this->client->getInternalResponse()->getContent());
        $zip = new ZipArchive();
        self::assertTrue($zip->open($path));
        $files = [];

        for ($i = 0; $i < $zip->numFiles; ++$i) {
            $name = Type\string()->coerce($zip->getNameIndex($i));
            $files[$name] = Type\string()->coerce($zip->getFromIndex($i));
        }

        $zip->close();
        Filesystem\delete_file($path);

        return $files;
    }

    /** @return list<array<string, mixed>> */
    private function records(mixed $page): array
    {
        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce(Type\dict(Type\string(), Type\mixed())->coerce($page)['records'] ?? null);
    }

    /** @return list<string> */
    private function ids(mixed $page): array
    {
        return Vec\map($this->records($page), static fn (array $record): string => Type\string()->coerce($record['id']));
    }

    /**
     * @param list<string>         $companions
     * @param array<string, mixed> $needs
     */
    private function add(string $event, string $name, ?string $email, ?string $mobile, array $companions = [], array $needs = [], ?string $key = null): string
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $event . '/guests', [
            'fullName' => $name,
            'email' => $email ?? '',
            'mobile' => ['countryCode' => 'NG', 'number' => $mobile ?? ''],
            'companions' => Vec\map($companions, static fn (string $companion): array => ['fullName' => $companion]),
            ...[] === $needs ? [] : ['needs' => $needs],
        ], key: $key);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
    }

    /** @return array<string, mixed> */
    private function details(string $event, string $guest): array
    {
        return Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', '/api/events/' . $event . '/guests/' . $guest)['guest'] ?? null);
    }

    private function delivery(string $guest, string $address): string
    {
        $id = Uuid::v7()->toRfc4122();
        self::service(Connection::class)->executeStatement(
            <<<'SQL'
                WITH s AS (
                    INSERT INTO scheduled_notifications (id, type, cancellation_key, source_id, trigger, due_at, audience, payload, priority, status, created_at)
                    VALUES (gen_random_uuid(), 'guest.message', :source, :source, '{}', :now, '{}', '{}', 0, 'fanned_out', :now)
                    RETURNING id
                )
                INSERT INTO notification_deliveries (id, scheduled_notification_id, event_id, type, source_id, recipient_kind, recipient_id, channel, priority, status, due_at, next_attempt_at, attempts, created_at, address, finished_at)
                SELECT :id, s.id, :event, 'guest.message', :source, 'guest', :guest, 'email', 0, 'sent', :now, :now, 1, :now, :address, :now FROM s
                SQL,
            ['id' => $id, 'event' => $this->wedding, 'source' => Uuid::v7()->toRfc4122(), 'guest' => $guest, 'now' => '2026-11-05 14:00:00', 'address' => $address],
        );

        return $id;
    }

    private function seatAndFeed(string $guestId): void
    {
        $guest = self::em()->find(Guest::class, $guestId) ?? self::fail('no guest');
        $plan = new SeatingPlan($guest->getEvent(), null, 2000, 2000, null);
        $table = new SeatingTable($plan, 'Table 4', NameNormaliser::key('Table 4'), TableShape::Round, 100, 100, null);
        $main = new MenuCourse($guest->getEvent(), 'Main', null, 0);
        $jollof = new MenuDish($main, null, 'Jollof rice', null, ['celery'], [], 0);
        self::em()->persist($plan);
        self::em()->persist($table);
        self::em()->persist($main);
        self::em()->persist($jollof);
        self::em()->persist(new SeatAssignment($guest, $table, 1));
        self::em()->persist(new MealAnswer($guest, $main, MealAnswerKind::Chosen, $jollof, null, [], []));
        self::em()->flush();
    }

    private function kitchenCopy(string $guestId, string $otherId): string
    {
        $event = self::em()->find(Event::class, $this->wedding) ?? self::fail('no event');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $copy = new KitchenCopy($event, new DateTimeImmutable(), $owner, true, [
            'allergic' => [['id' => $guestId, 'name' => self::ADAEZE], ['id' => $otherId, 'name' => 'Bisi Adewale']],
            'people' => [['id' => $guestId, 'name' => self::ADAEZE]],
            'changes' => ['lines' => [['guest' => $guestId, 'who' => self::ADAEZE]]],
        ]);
        self::em()->persist($copy);
        self::em()->flush();

        return $copy->getId()->toRfc4122();
    }

    private function turn(string $event): string
    {
        $turn = new AssistantInteraction(
            actorType: Actor::System,
            actorId: null,
            actorLabel: null,
            sessionId: 'session-abc',
            organisationId: $this->organisation->getId(),
            eventId: Uuid::fromString($event),
            context: 'organiser',
            usageFeature: 'assistant.organiser',
            provider: 'scripted',
            model: 'scripted-1',
            locale: 'en',
            outcome: 'answered',
            systemPrompt: 'system',
            userPrompt: 'Is Adaeze seated?',
            resourceContext: 'Guest: Adaeze',
            toolsOffered: [],
            toolCalled: null,
            response: 'At table 4.',
            inputTokens: 1200,
            outputTokens: 340,
        );
        self::em()->persist($turn);
        self::em()->flush();

        return $turn->getId()->toRfc4122();
    }

    /** @return list<mixed> */
    private function turnText(string $id): array
    {
        $row = self::service(Connection::class)->fetchAssociative('SELECT system_prompt, user_prompt, resource_context, response FROM assistant_interactions WHERE id = :id', ['id' => $id]) ?: self::fail('no turn');

        return Vec\values($row);
    }

    /** @return array<string, mixed> */
    private function counts(string $event): array
    {
        self::em()->clear();

        return Type\dict(Type\string(), Type\mixed())->coerce(self::service(HeadcountCalculator::class)->forEvent(self::em()->find(Event::class, $event) ?? self::fail('no event'))['counts']);
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return array<string, mixed>
     */
    private function anonymous(string $method, string $path, array $body): array
    {
        $this->client->request($method, $path, server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'en'], content: Json\encode($body));

        return $this->last();
    }

    /** @return array{mixed, mixed} the address and the state */
    private function deliveryRow(string $id): array
    {
        $row = self::service(Connection::class)->fetchAssociative('SELECT address, status FROM notification_deliveries WHERE id = :id', ['id' => $id]) ?: self::fail('no delivery');

        return [$row['address'], $row['status']];
    }

    private function rows(string $from): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM ' . $from));
    }

    private function token(string $event, string $guest): string
    {
        $body = $this->as($this->owner, 'GET', '/api/events/' . $event . '/guests/' . $guest . '/link');
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return Str\after(Type\string()->coerce($body['url'] ?? null), '/i/') ?? self::fail('no token');
    }

    private function open(#[SensitiveParameter] string $token): void
    {
        $this->client->request('POST', '/api/guest-links/page', server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'en'], content: Json\encode(['token' => $token]));
    }

    private function reply(#[SensitiveParameter] string $token, string $answer): void
    {
        $this->client->request('POST', '/api/guest-links/reply', server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'en'], content: Json\encode(['token' => $token, 'answer' => $answer]));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private function live(string $name): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => $name, 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        $this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $id;
    }

    private function path(): string
    {
        return '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/their-data';
    }

    private function account(string $address): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Person', self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address, SeededRole $seeded, ?EventRole $on): User
    {
        $user = $this->account($address);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => $seeded]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();

        if (null !== $on) {
            self::onEvent($user, $this->wedding, $on);
        }

        return $user;
    }

    /** @return array<string, mixed> */
    private function as(User $user, string $method, string $path, mixed $body = null, ?string $key = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
        ] + (null === $key ? [] : ['HTTP_IDEMPOTENCY_KEY' => $key]), content: null === $body ? null : Json\encode($body));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    /** @return array<string, mixed> without the correlation id, which differs on every answer */
    private function problem(): array
    {
        $problem = $this->last();
        unset($problem['correlationId']);

        return $problem;
    }

    private function code(): ?string
    {
        $type = $this->last()['type'] ?? null;

        return \is_string($type) ? Str\after_last($type, '/') : null;
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
