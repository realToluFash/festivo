<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\AI\InteractionEraser;
use App\AI\Interfaces\AssistantInterface;
use App\AI\Interfaces\DraftMeterInterface;
use App\AI\Model\ToolDefinition;
use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\CatalogueKeeper;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\AssistantInteraction;
use App\Entity\CatalogueVersion;
use App\Entity\FloorPlanUpload;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\AssistantContext;
use App\Enum\CataloguePart;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Enum\UploadPurpose;
use App\Enum\UsageKind;
use App\Locale\NameNormaliser;
use App\Storage\ObjectStore;
use App\Tests\ApiTestCase;
use App\Tests\Double\Assistant\RecordingAssistant;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Imagick;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Encoding\Hex;
use Psl\Hash;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;
use Symfony\Component\Uid\UuidV7;

/** A venue's floor plan read into the room (sc-3996): what is uploaded, proposed, charged, accepted, taken back and erased. */
final class AssistantFloorPlanTest extends ApiTestCase
{
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string SESSION = 'floor-plan-session';

    private const string CALL = 'scripted_call_1';

    private const array ROUND = ['shape' => 'round', 'x' => 500, 'y' => 500, 'width' => 180, 'height' => 180, 'label' => '', 'seatsWritten' => 0, 'chairsDrawn' => 0];

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        $this->owner = $this->account('owner@ire.events');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->newEventWithARoom();
        $this->credit(100);
    }

    #[Test]
    public function aPhotoIsProposedAsARoomOnAnIncludedDraftWithNoCreditTaken(): void
    {
        $answer = $this->proposed($this->photo());

        self::assertSame(['credits' => 0, 'creditsLeft' => 100, 'includedDraft' => true], $answer['charged']);
        self::assertSame(
            [
                ['table', 'head', 'Head table', '', 6, 240, 75, 0, 1000, 330],
                ['table', 'round', 'Table 1', '', 10, 180, 180, 0, 350, 600],
                ['table', 'round', 'Table 2', '', 8, 180, 180, 0, 350, 950],
                ['table', 'round', 'Table 3', '', 10, 180, 180, 0, 1650, 600],
                ['table', 'rectangular', 'Table 4', '', 4, 120, 120, 0, 1650, 950],
                ['feature', 'stage', '', '', 0, 600, 200, 0, 1000, 110],
                ['feature', 'dance_floor', '', '', 0, 460, 460, 0, 1000, 750],
                ['feature', 'exit', '', '', 0, 160, 30, 0, 1000, 1185],
                ['feature', 'area', 'Cloakroom', '', 0, 200, 200, 0, 120, 120],
            ],
            Vec\map($answer['parts'], static fn (array $part): array => [$part['item'], $part['kind'], $part['name'], $part['planLabel'], $part['seats'], $part['widthCm'], $part['lengthCm'], $part['rotation'], $part['xCm'], $part['yCm']]),
        );
        self::assertSame([['Table 5', 'the room editor has no table of this shape']], self::leftOut($answer));
        self::assertSame([[1, 1, 0]], $this->records());
        self::assertTrue($this->interaction()->hasDeliveredProposal());
    }

    /** The model gives a turned table's own sides, never the box round it. */
    #[Test]
    public function aTurnedTableKeepsItsOwnSides(): void
    {
        $turned = [['shape' => 'rectangular', 'x' => 1000, 'y' => 600, 'width' => 180, 'height' => 75, 'rotation' => 124, 'label' => '', 'seatsWritten' => 6, 'chairsDrawn' => 0], ['shape' => 'square', 'x' => 300, 'y' => 300, 'width' => 80, 'height' => 80, 'rotation' => 45, 'label' => '', 'seatsWritten' => 4, 'chairsDrawn' => 0], ['shape' => 'rectangular', 'x' => 1600, 'y' => 600, 'width' => 75, 'height' => 180, 'label' => '', 'seatsWritten' => 6, 'chairsDrawn' => 0]];

        $answer = $this->proposed(self::pdf(self::room($turned)));

        self::assertSame([[180, 75, 120], [80, 80, 45], [180, 75, 90]], Vec\map($answer['parts'], static fn (array $part): array => [$part['widthCm'], $part['lengthCm'], $part['rotation']]));
    }

    #[Test]
    public function acceptAddsEachItemAsThePersonsOwnAndUndoTakesExactlyThemBack(): void
    {
        $parts = $this->proposed($this->photo())['parts'];

        $first = $this->accept(Vec\slice($parts, 0, 1));
        $rest = $this->accept(Vec\slice($parts, 1));

        self::assertSame([[1, 0], [8, 0]], [[Iter\count($first['added']), Iter\count($first['refused'])], [Iter\count($rest['added']), Iter\count($rest['refused'])]]);
        self::assertSame([5, 4], $this->counted());
        $entries = self::em()->getConnection()->fetchAllAssociative("SELECT action, actor_label, assistant_proposed_in FROM audit_entries WHERE action IN ('seating.table_added', 'seating.feature_added')");
        self::assertCount(9, $entries);
        self::assertSame([['Person', $this->interaction()->getId()->toRfc4122()]], Vec\unique(Vec\map($entries, static fn (array $entry): array => [$entry['actor_label'], $entry['assistant_proposed_in']])));

        $this->undo($rest['added']);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([1, 0], $this->counted());
        self::assertSame([[1, 1, 0]], $this->records(), 'nothing accepted, taken back or accepted again is charged');
    }

    #[Test]
    public function undoTakesNothingBackOnceAnyOfItWasChanged(): void
    {
        $added = $this->accept($this->proposed($this->photo())['parts'])['added'];
        $this->as($this->owner, 'PATCH', $this->plan() . '/tables/' . $added[1]['id'], ['seats' => 9], '"' . $added[1]['version'] . '"');
        self::assertSame(200, $this->statusCode());

        $this->undo($added);

        self::assertSame(409, $this->statusCode());
        self::assertSame([5, 4], $this->counted());
    }

    #[Test]
    public function anItemThatNoLongerFitsIsRefusedAloneWithItsReason(): void
    {
        $moved = $this->tableAt('cocktail', 'Tall one', 1900, 1100, new DateTimeImmutable('-1 hour'));
        $parts = $this->proposed($this->photo())['parts'];
        [$head, $one, $two, $three, $four] = $parts;
        self::em()->getConnection()->executeStatement('UPDATE seating_tables SET x_cm = 1650, y_cm = 600 WHERE id = ?', [$moved]);
        $this->tableAt('round', 'Table 4', 350, 600);

        $answer = $this->accept([$head, $one, $two, $three, $four, [...$parts[5], 'xCm' => 100]]);

        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        self::assertSame([$head['key'], $two['key']], Vec\map($answer['added'], static fn (array $item): string => $item['key']));
        self::assertSame([
            [$one['key'], 'It would now overlap Table 4, added to the room since this was proposed.'],
            [$three['key'], 'It would now overlap Tall one, changed since this was proposed.'],
            [$four['key'], 'This plan already has a table called Table 4.'],
            [$parts[5]['key'], 'It would now fall outside the room.'],
        ], Vec\map($answer['refused'], static fn (array $item): array => [$item['key'], $item['reason']]));
    }

    #[Test]
    public function aStageTooWideForARoomMadeNarrowerIsRefusedAloneAndTheTableBesideItIsAdded(): void
    {
        [$table, $stage] = $this->proposed(self::pdf(self::room(
            [[...self::ROUND, 'x' => 500, 'y' => 700]],
            [['kind' => 'stage', 'shape' => 'rectangle', 'x' => 1000, 'y' => 100, 'width' => 2000, 'height' => 200, 'name' => '']],
        )))['parts'];
        self::assertSame(['stage', 2000], [$stage['kind'], $stage['widthCm']]);
        self::em()->getConnection()->executeStatement('UPDATE seating_plans SET width_cm = 1900');
        self::em()->clear();

        $answer = $this->accept([$stage, $table]);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([$table['key']], Vec\map($answer['added'], static fn (array $item): string => $item['key']));
        self::assertSame([['key' => $stage['key'], 'reason' => 'It would now fall outside the room.']], $answer['refused']);

        $this->accept([[...$stage, 'widthCm' => 50_001]]);
        self::assertSame(422, $this->statusCode(), 'wider than any room is not a room that changed');
    }

    #[Test]
    public function whatBreaksARuleOfTheRoomIsLeftOutWithItsReason(): void
    {
        $this->tableAt('round', 'Table 1', 1000, 600);
        $answer = $this->proposed(self::pdf(self::room([
            [...self::ROUND, 'x' => 1000, 'y' => 600, 'label' => 'On another'],
            [...self::ROUND, 'x' => 2300, 'label' => 'Outside'],
            [...self::ROUND, 'seatsWritten' => 40, 'label' => 'Many'],
            [...self::ROUND, 'shape' => 'rectangular', 'width' => 1100, 'height' => 80, 'label' => 'Long'],
            [...self::ROUND, 'shape' => 'rectangular', 'width' => 180, 'height' => 30, 'label' => 'Narrow'],
            [...self::ROUND, 'shape' => 'oval', 'width' => 200, 'height' => 100, 'label' => 'Kept'],
            'not a table',
        ], [
            ['kind' => 'area', 'shape' => 'rectangle', 'x' => 1600, 'y' => 200, 'width' => 200, 'height' => 200, 'name' => ''],
            ['kind' => 'area', 'shape' => 'rectangle', 'x' => 1600, 'y' => 200, 'width' => 200, 'height' => 200, 'name' => Str\repeat('Buffet ', 7)],
        ])));

        self::assertSame([
            ['On another', 'it overlaps Table 1, already in the room'],
            ['Outside', 'it falls outside the room'],
            ['Many', 'it has 40 seats, and a table takes 1 to 30'],
            ['Long', 'one side is 11 m, and a table’s sides are 40 cm to 10 m'],
            ['Narrow', 'one side is 30 cm, and a table’s sides are 40 cm to 10 m'],
            ['', 'it was incomplete'],
            ['', 'the plan writes no name for it'],
            [Str\trim(Str\repeat('Buffet ', 7)), 'its name is over 40 characters'],
        ], self::leftOut($answer));
        self::assertSame([['rectangular', 'Kept']], Vec\map($answer['parts'], static fn (array $part): array => [$part['kind'], $part['name']]));
    }

    #[Test]
    public function aLabelMissingTooLongOrTakenGivesTheNextFreeNameAndSaysWhatThePlanCallsIt(): void
    {
        $this->tableAt('round', 'Table 1', 1800, 1000);
        $long = 'The table for the bride’s family';
        $answer = $this->proposed(self::pdf(self::room([
            [...self::ROUND, 'x' => 200, 'label' => 'TABLE 1'],
            [...self::ROUND, 'x' => 600, 'label' => $long],
            [...self::ROUND, 'x' => 1000, 'label' => 'Table 2'],
            [...self::ROUND, 'x' => 1400, 'label' => 'Élan'],
            [...self::ROUND, 'x' => 1800, 'label' => 'elan'],
        ])));

        self::assertSame(
            [['Table 3', 'TABLE 1'], ['Table 4', $long], ['Table 2', ''], ['Élan', ''], ['Table 5', 'elan']],
            Vec\map($answer['parts'], static fn (array $part): array => [$part['name'], $part['planLabel']]),
        );
    }

    #[Test]
    public function thePlansOuterWallsAreTheRoomsWhateverSizeThePictureIs(): void
    {
        $answer = $this->proposed(self::pdf(['walls' => [100, 50, 1100, 650], 'tables' => [[...self::ROUND, 'x' => 600, 'y' => 350, 'width' => 90, 'height' => 90]], 'features' => []]));

        self::assertSame([[180, 1000, 600]], Vec\map($answer['parts'], static fn (array $part): array => [$part['widthCm'], $part['xCm'], $part['yCm']]));
    }

    #[Test]
    public function tablesReadALittleTooCloseAreSetApartSoNothingProposedOverlaps(): void
    {
        $parts = $this->proposed(self::pdf(self::room([[...self::ROUND, 'x' => 500], [...self::ROUND, 'x' => 730], [...self::ROUND, 'x' => 960]])))['parts'];
        self::assertCount(3, $parts);

        self::assertSame([3, 0], [Iter\count($this->accept($parts)['added']), Iter\count($this->last()['refused'] ?? [])]);
    }

    #[Test]
    public function aPlanWithNothingOnItOrEverythingLeftOutIsFree(): void
    {
        $chat = $this->chat($this->upload("%PDF-1.4\n%soirely-nothing\n1 0 obj <</Type /Page>> endobj\n", 'application/pdf'));
        self::assertSame(200, $this->statusCode(), Json\encode($chat));
        self::assertNull(self::data($chat)['toolCall'] ?? null);

        $answer = $this->proposed(self::pdf(self::room([[...self::ROUND, 'shape' => 'other']])));
        self::assertSame([[], ['credits' => 0, 'creditsLeft' => 100, 'includedDraft' => false]], [$answer['parts'], $answer['charged']]);
        $answer = $this->proposed(self::pdf(self::room([])));
        self::assertSame([[], ['credits' => 0, 'creditsLeft' => 100, 'includedDraft' => false]], [$answer['parts'], $answer['charged']]);

        self::assertSame([], $this->records());
        self::assertSame(0, $this->held());
    }

    #[Test]
    public function withNoIncludedDraftLeftItCostsWhatAnyDraftDoesOnceAndTheMarkStays(): void
    {
        $this->useIncludedDrafts();

        self::assertSame(['credits' => 13, 'creditsLeft' => 87, 'includedDraft' => false], $this->proposed($this->photo())['charged']);

        self::assertSame([[1, 0, 13]], $this->records());
    }

    #[Test]
    public function anIncludedDraftIsEnoughWithNoCredits(): void
    {
        $this->credit(-100);

        self::assertSame(['credits' => 0, 'creditsLeft' => 0, 'includedDraft' => true], $this->proposed($this->photo())['charged']);
    }

    #[Test]
    public function exactlyADraftsCreditsAreEnough(): void
    {
        $this->useIncludedDrafts();
        $this->credit(-87);

        self::assertSame(['credits' => 13, 'creditsLeft' => 0, 'includedDraft' => false], $this->proposed($this->photo())['charged']);
    }

    #[Test]
    public function aLowerDraftPriceIsTheFloorPlansPriceAtOnce(): void
    {
        $costs = self::service(Catalogue::class)->unitCosts();
        $terms = (self::em()->find(CatalogueVersion::class, $costs->versionId) ?? self::fail('missing'))->getTerms();
        $terms['ai'] = [...Type\dict(Type\string(), Type\mixed())->coerce($terms['ai'] ?? []), 'proposal' => 12];
        self::service(CatalogueKeeper::class)->publish(CataloguePart::UnitCosts, '2027-03-01', $terms, 'Cheaper drafts', 'Ada at Soirely');
        $this->useIncludedDrafts();

        self::assertSame(['credits' => 12, 'creditsLeft' => 88, 'includedDraft' => false], $this->proposed($this->photo())['charged']);
    }

    /** The upload was offered while a draft could be paid for, and another draft took it. */
    #[Test]
    public function withNoDraftLeftAndACreditTooFewItIsRefusedBeforeAnythingIsStoredSentOrRun(): void
    {
        $photo = $this->photo();
        $upload = $this->upload($photo);
        $this->chat($upload);
        $this->useIncludedDrafts();
        $this->credit(-88);

        $refusals = [$this->askUpload('image/jpeg', Str\Byte\length($photo)), $this->chat($upload), $this->callTool(self::room([self::ROUND]))];

        foreach ($refusals as $refusal) {
            self::assertSame(403, $refusal['status'] ?? null);
            self::assertStringEndsWith('drafting_off', Type\string()->coerce($refusal['type'] ?? null));
            self::assertMatchesRegularExpression('/^\d{4}-\d{2}-\d{2}$/', Type\string()->coerce($refusal['backOn'] ?? null));
        }
        self::assertSame(1, self::em()->getRepository(AssistantInteraction::class)->count([]), 'only the turn asked with a draft left reached the model');
        self::assertSame(1, self::em()->getRepository(FloorPlanUpload::class)->count([]));
        self::assertSame([[], 0], [$this->records(), $this->held()]);
    }

    #[Test]
    public function someoneWhoCannotChangeTheRoomIsOfferedNothingAndRefusedEverywhere(): void
    {
        $parts = $this->proposed($this->photo())['parts'];
        $viewer = $this->member('viewer@ire.events', SeededRole::Member, EventRole::CanView);
        $upload = self::em()->getRepository(FloorPlanUpload::class)->findAll()[0]->getId()->toRfc4122();

        self::assertSame(['propose_room'], Vec\filter($this->toolsListed($this->owner), static fn (string $tool): bool => Str\starts_with($tool, 'propose')));
        self::assertNotContains('propose_room', $this->toolsListed($viewer));
        $this->askUpload('image/jpeg', 5000, $viewer);
        self::assertSame(403, $this->statusCode());
        $this->accept($parts, $viewer);
        self::assertSame(403, $this->statusCode());
        $this->chat($upload, $viewer);
        self::assertSame(400, $this->statusCode());
        self::assertSame([0, 0], $this->counted());
        self::assertSame([[1, 1, 0]], $this->records());
    }

    #[Test]
    public function onlyThePersonWhoUploadedItCanHaveItRead(): void
    {
        $upload = $this->upload($this->photo());
        $editor = $this->member('editor@ire.events', SeededRole::Member, EventRole::CanEdit);

        $refused = $this->chat($upload, $editor);

        self::assertSame(422, $this->statusCode());
        self::assertSame(['This floor plan is no longer here. Upload it again.'], self::violations($refused));
    }

    #[Test]
    #[DataProvider('provideFilesThatCannotBeRead')]
    public function aFileThePanelWouldNotSendIsRefusedAgainBeforeTheModelIsAsked(string $bytes, string $why): void
    {
        $assistant = new RecordingAssistant();
        $this->assistantAnswers($assistant);

        $refused = $this->chat($this->upload($bytes));

        self::assertSame([422, [$why], 0], [$this->statusCode(), self::violations($refused), $assistant->sent]);
        self::assertSame([], $this->records());
    }

    /** @return iterable<string, array{string, string}> */
    public static function provideFilesThatCannotBeRead(): iterable
    {
        yield 'an image under 1,000 px on its long edge' => [self::picture(999, 700), 'Too small to read. Send a picture at least 1,000 pixels on its longer side.'];
        yield 'text called a photo' => ['a list of tables', 'This file format cannot be read. Send a JPEG, PNG, HEIC or PDF.'];
        yield 'an SVG' => ['<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="2000"/>', 'This file format cannot be read. Send a JPEG, PNG, HEIC or PDF.'];
        $whole = self::picture(1600, 1000);
        $png = self::picture(1600, 1000, 'png');
        $damaged = 'The file may be damaged, so try another copy or take a new photo of the floor plan.';
        yield 'a JPEG cut off halfway' => [Str\Byte\slice($whole, 0, Str\Byte\length($whole) >> 1), $damaged];
        yield 'a JPEG header with a noise body' => [Str\Byte\slice($whole, 0, (Str\Byte\search($whole, "\xFF\xDA") ?? 0) + 14) . self::noise(), $damaged];
        yield 'a PNG cut off halfway' => [Str\Byte\slice($png, 0, Str\Byte\length($png) >> 1), $damaged];
        yield 'a PDF of two pages' => ["%PDF-1.4\n1 0 obj <</Type /Pages>> endobj 2 0 obj <</Type /Page>> endobj 3 0 obj <</Type /Page>> endobj\n", 'The PDF has more than one page. Send the page with the floor plan on it.'];
    }

    #[Test]
    public function aWholeJpegWithNoEndMarkerIsStillRead(): void
    {
        self::assertNotSame([], $this->proposed(Str\Byte\strip_suffix(self::picture(1600, 1000), "\xFF\xD9"))['parts']);
    }

    #[Test]
    public function anUploadOfAnotherTypeOrOverTenMegabytesIsRefusedBeforeItIsSigned(): void
    {
        self::assertSame(['This file format cannot be read. Send a JPEG, PNG, HEIC or PDF.'], self::violations($this->askUpload('image/gif', 5000)));
        self::assertSame(['The floor plan is over 10 MB.'], self::violations($this->askUpload('image/png', 10 * 1024 * 1024 + 1)));
        self::assertSame(0, self::em()->getRepository(FloorPlanUpload::class)->count([]));
    }

    #[Test]
    public function whatIsSentIsUprightWithNoMetadataAndNothingSaidBefore(): void
    {
        $assistant = new RecordingAssistant();
        $this->assistantAnswers($assistant);
        $exif = "Exif\0\0MM\0*\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0\x06\0\0\0\0\0\0";
        $photo = self::picture(1600, 1000);
        $sideways = Str\Byte\slice($photo, 0, 2) . "\xFF\xE1" . \pack('n', Str\Byte\length($exif) + 2) . $exif . Str\Byte\slice($photo, 2);

        $this->chat($this->upload($sideways), earlier: [['role' => 'user', 'content' => 'Ada is allergic to nuts'], ['role' => 'assistant', 'content' => 'Noted.']]);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $turns = $assistant->asked->conversation ?? [];
        self::assertCount(1, $turns);
        $sent = new Imagick();
        $sent->readImageBlob($turns[0]->attachment->bytes ?? self::fail('no plan was sent'));
        self::assertSame([1000, 1600, []], [$sent->getImageWidth(), $sent->getImageHeight(), $sent->getImageProperties('exif:*')]);
        self::assertSame(['propose_room'], Vec\map($assistant->asked->tools ?? [], static fn (ToolDefinition $tool): string => $tool->name));
    }

    #[Test]
    public function theFileIsErasedThirtyDaysAfterItsUploadAndTheRoomStays(): void
    {
        $this->accept($this->proposed($this->photo())['parts']);
        $file = self::em()->getRepository(FloorPlanUpload::class)->findAll()[0];
        $key = $file->getObjectKey();
        $store = self::service(ObjectStore::class);

        $this->uploadedAgo($file, '29 days 23 hours');
        self::service(InteractionEraser::class)->eraseDue();
        self::assertNotNull($store->uploadSize(UploadPurpose::FloorPlan, $key));

        $this->uploadedAgo($file, '30 days 1 minute');
        self::service(InteractionEraser::class)->eraseDue();

        self::assertNull($store->uploadSize(UploadPurpose::FloorPlan, $key));
        self::assertSame(0, self::em()->getRepository(FloorPlanUpload::class)->count([]));
        self::assertSame([5, 4], $this->counted());
    }

    #[Test]
    public function erasingItsEventEarlyTakesTheFileAtOnceEvenOneThatArrivesLate(): void
    {
        $this->proposed($this->photo());
        $key = self::em()->getRepository(FloorPlanUpload::class)->findAll()[0]->getObjectKey();
        $store = self::service(ObjectStore::class);

        self::service(InteractionEraser::class)->eraseForEvent(Uuid::fromString($this->eventId));

        self::assertNull($store->uploadSize(UploadPurpose::FloorPlan, $key));
        self::assertSame(1, self::em()->getRepository(FloorPlanUpload::class)->count([]), 'kept while its signed URL can still be used');
        self::em()->getConnection()->executeStatement("UPDATE floor_plan_uploads SET uploaded_at = uploaded_at - INTERVAL '1 hour', erase_from = erase_from - INTERVAL '1 hour'");
        self::em()->clear();
        self::service(InteractionEraser::class)->eraseDue();
        self::assertSame(0, self::em()->getRepository(FloorPlanUpload::class)->count([]));
    }

    #[Test]
    public function erasingItsOrganisationEarlyTakesTheFileAtOnceAndLeavesAnotherOrganisations(): void
    {
        $erased = $this->organisation->getId();
        $this->upload($this->photo());
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $this->organisation = self::service(OrganisationFounder::class)->found($owner, 'Òwò Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->newEventWithARoom();
        $this->upload($this->photo());
        $files = self::em()->getRepository(FloorPlanUpload::class);
        $gone = $files->findOneBy(['organisationId' => $erased])?->getObjectKey() ?? self::fail('no upload to erase');
        $kept = $files->findOneBy(['organisationId' => $this->organisation->getId()])?->getObjectKey() ?? self::fail('no upload to keep');
        $store = self::service(ObjectStore::class);
        self::assertNotNull($store->uploadSize(UploadPurpose::FloorPlan, $gone));

        self::service(InteractionEraser::class)->eraseForOrganisation($erased);

        self::assertNull($store->uploadSize(UploadPurpose::FloorPlan, $gone));
        self::assertNotNull($store->uploadSize(UploadPurpose::FloorPlan, $kept));
    }

    #[Test]
    public function anAcceptNamesItsOwnProposeCall(): void
    {
        $parts = $this->proposed($this->photo())['parts'];

        $this->accept($parts, callId: null);
        self::assertSame(422, $this->statusCode());
        $this->accept($parts, callId: 'never_issued');
        self::assertSame(400, $this->statusCode());
        self::assertSame([0, 0], $this->counted());
    }

    /** @return array{parts: list<array<string, mixed>>, leftOut: list<array{part: mixed, reason: string}>, charged: array{credits: int, creditsLeft: int, includedDraft: bool}} */
    private function proposed(string $bytes): array
    {
        $body = $this->chat($this->upload($bytes));
        self::assertSame(200, $this->statusCode(), Json\encode($body));
        $call = Type\shape(['name' => Type\string(), 'args' => Type\dict(Type\string(), Type\mixed()), 'callId' => Type\string()])->coerce(self::data($body)['toolCall'] ?? null);
        self::assertSame(['propose_room', self::CALL], [$call['name'], $call['callId']]);
        $body = $this->callTool($call['args']);
        self::assertSame(200, $this->statusCode(), Json\encode($body));
        $data = Type\shape(['result' => Type\shape([
            'parts' => Type\vec(Type\dict(Type\string(), Type\mixed())),
            'leftOut' => Type\vec(Type\shape(['part' => Type\mixed(), 'reason' => Type\string()])),
        ], true), 'charged' => Type\shape(['credits' => Type\int(), 'creditsLeft' => Type\int(), 'includedDraft' => Type\bool()])], true)->coerce(self::data($body));

        return ['parts' => $data['result']['parts'], 'leftOut' => $data['result']['leftOut'], 'charged' => $data['charged']];
    }

    /** @param list<mixed> $tables
     * @param list<mixed> $features
     *
     * @return array<string, mixed> */
    private static function room(array $tables, array $features = []): array
    {
        return ['walls' => [0, 0, 2000, 1200], 'tables' => $tables, 'features' => $features];
    }

    /** @param array<string, mixed> $room */
    private static function pdf(array $room): string
    {
        return "%PDF-1.4\n%soirely-room " . Json\encode($room) . "\n1 0 obj <</Type /Pages /Count 1>> endobj 2 0 obj <</Type /Page>> endobj\n";
    }

    private function photo(): string
    {
        return self::picture(1200, 800);
    }

    private static function picture(int $width, int $height, string $format = 'jpeg'): string
    {
        $image = new Imagick();
        $image->newImage($width, $height, 'white', $format);

        return $image->getImageBlob();
    }

    private static function noise(): string
    {
        return Hex\decode(Str\join(Vec\map(Vec\range(1, 2000), static fn (int $at): string => Hash\hash('sc-3996 ' . $at, Hash\Algorithm::Sha256)), ''));
    }

    /** @param array{leftOut: list<array{part: mixed, reason: string}>, ...} $answer
     * @return list<array{string, string}> */
    private static function leftOut(array $answer): array
    {
        return Vec\map($answer['leftOut'], static fn (array $one): array => [\is_array($one['part']) ? Type\string()->coerce($one['part']['label'] ?? '') : '', $one['reason']]);
    }

    /** @param array<string, mixed> $problem
     * @return list<string> */
    private static function violations(array $problem): array
    {
        return Vec\map(Type\vec(Type\shape(['message' => Type\string()], true))->coerce($problem['violations'] ?? []), static fn (array $one): string => $one['message']);
    }

    /** @param array<string, mixed> $body
     * @return array<string, mixed> */
    private static function data(array $body): array
    {
        return Type\dict(Type\string(), Type\mixed())->coerce($body['data'] ?? null);
    }

    /** @return array<string, mixed> */
    private function askUpload(string $contentType, int $size, ?User $by = null): array
    {
        return $this->as($by ?? $this->owner, 'POST', $this->plan() . '/floor-plan-uploads', ['contentType' => $contentType, 'size' => $size, 'filename' => 'plan']);
    }

    private function upload(string $bytes, string $contentType = 'image/jpeg'): string
    {
        $contentType = Str\starts_with($bytes, '%PDF') ? 'application/pdf' : $contentType;
        $body = $this->askUpload($contentType, Str\Byte\length($bytes));
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $signed = Type\shape(['id' => Type\string(), 'upload' => Type\shape(['url' => Type\string()], true)])->coerce($body);

        $handle = \curl_init($signed['upload']['url']);
        \curl_setopt_array($handle, [\CURLOPT_CONNECT_TO => ['::storage:4566'], \CURLOPT_CUSTOMREQUEST => 'PUT', \CURLOPT_POSTFIELDS => $bytes, \CURLOPT_HTTPHEADER => ['Content-Type: ' . $contentType], \CURLOPT_RETURNTRANSFER => true, \CURLOPT_TIMEOUT => 30]);
        \curl_exec($handle);
        self::assertSame(200, \curl_getinfo($handle, \CURLINFO_HTTP_CODE));

        return $signed['id'];
    }

    /** @param list<array{role: string, content: string}> $earlier
     * @return array<string, mixed> */
    private function chat(string $upload, ?User $by = null, array $earlier = []): array
    {
        return $this->as($by ?? $this->owner, 'POST', '/api/assistant/events/' . $this->eventId . '/chat', [
            'context' => AssistantContext::FloorPlan->value,
            'sessionId' => self::SESSION,
            'floorPlan' => $upload,
            'messages' => [...$earlier, ['role' => 'user', 'content' => 'Read this floor plan.']],
        ]);
    }

    /** @param array<string, mixed> $args
     * @return array<string, mixed> */
    private function callTool(array $args): array
    {
        return $this->as($this->owner, 'POST', '/api/assistant/events/' . $this->eventId . '/tools/call', ['sessionId' => self::SESSION, 'callId' => self::CALL, 'name' => 'propose_room', 'args' => $args]);
    }

    /** @param list<array<string, mixed>> $parts
     * @return array{added: list<array{key: string, kind: string, id: string, version: int}>, refused: list<array{key: string, reason: string}>} */
    private function accept(array $parts, ?User $by = null, ?string $callId = self::CALL): array
    {
        $items = Vec\map($parts, static fn (array $part): array => Dict\diff_by_key($part, ['eventId' => 0, 'planLabel' => 0]));

        $body = $this->as($by ?? $this->owner, 'POST', $this->plan() . '/assistant/room/accept', ['items' => $items], callId: $callId);

        return Type\shape([
            'added' => Type\vec(Type\shape(['key' => Type\string(), 'kind' => Type\string(), 'id' => Type\string(), 'version' => Type\int()])),
            'refused' => Type\vec(Type\shape(['key' => Type\string(), 'reason' => Type\string()])),
        ])->coerce(['added' => $body['added'] ?? [], 'refused' => $body['refused'] ?? []]);
    }

    /** @param list<array{key: string, kind: string, id: string, version: int}> $added */
    private function undo(array $added): void
    {
        $this->as($this->owner, 'POST', $this->plan() . '/assistant/room/undo', ['items' => Vec\map($added, static fn (array $item): array => ['kind' => $item['kind'], 'id' => $item['id'], 'version' => $item['version']])]);
    }

    /** @return list<string> */
    private function toolsListed(User $by): array
    {
        $body = $this->as($by, 'GET', '/api/assistant/events/' . $this->eventId . '/tools?context=floor_plan');
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return Vec\map(Type\vec(Type\shape(['name' => Type\string()], true))->coerce(self::data($body)['tools'] ?? null), static fn (array $tool): string => $tool['name']);
    }

    /** @return string its id */
    private function tableAt(string $shape, string $name, int $xCm, int $yCm, ?DateTimeImmutable $added = null): string
    {
        $body = $this->as($this->owner, 'POST', $this->plan() . '/tables', ['shape' => $shape]);
        $was = Type\string()->coerce($body['tableId'] ?? null);
        $id = null === $added ? $was : new UuidV7(UuidV7::generate($added))->toRfc4122();
        self::em()->getConnection()->executeStatement('UPDATE seating_tables SET id = ?, name = ?, name_key = ?, x_cm = ?, y_cm = ? WHERE id = ?', [$id, $name, NameNormaliser::key($name), $xCm, $yCm, $was]);
        self::em()->clear();

        return $id;
    }

    private function assistantAnswers(RecordingAssistant $assistant): void
    {
        self::getContainer()->set(AssistantInterface::class, $assistant);
    }

    /** @return array{int, int} the tables and features in the room */
    private function counted(): array
    {
        $count = static fn (string $table): int => Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM ' . $table));

        return [$count('seating_tables'), $count('seating_features')];
    }

    /** @return list<array{int, int, int}> the quantity, the included drafts and the credits of each AI request marked as a floor plan */
    private function records(): array
    {
        return Vec\map(self::em()->getConnection()->fetchAllAssociative("SELECT quantity, included_quantity, credits_taken FROM usage_records WHERE organisation_id = ? AND kind = 'ai_request' AND line = 'floor_plan'", [$this->organisation->getId()->toRfc4122()]), static fn (array $row): array => [Type\int()->coerce($row['quantity']), Type\int()->coerce($row['included_quantity']), Type\int()->coerce($row['credits_taken'])]);
    }

    private function useIncludedDrafts(): void
    {
        $meter = self::service(UsageMeter::class);

        for ($left = Type\int()->coerce(self::service(DraftMeterInterface::class)->drafting($this->organisation->getId())->includedLeft); $left > 0; --$left) {
            $draft = new MeteredUse(UsageKind::AiRequest);
            $meter->settle($meter->reserve($this->organisation->getId(), $draft)->reservationId, Uuid::v7()->toRfc4122(), $draft);
        }

        self::em()->clear();
    }

    private function held(): int
    {
        return Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT credits_held FROM billing_accounts WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)', [$this->organisation->getId()->toRfc4122()]));
    }

    private function credit(int $credits): void
    {
        self::em()->getConnection()->executeStatement('UPDATE billing_accounts SET credit_balance = credit_balance + ? WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)', [$credits, $this->organisation->getId()->toRfc4122()]);
    }

    private function interaction(): AssistantInteraction
    {
        self::em()->clear();

        return self::em()->getRepository(AssistantInteraction::class)->findOneBy([], ['id' => 'DESC']) ?? self::fail('no turn was recorded');
    }

    private function uploadedAgo(FloorPlanUpload $file, string $ago): void
    {
        self::em()->getConnection()->executeStatement("UPDATE floor_plan_uploads SET uploaded_at = NOW() AT TIME ZONE 'UTC' - CAST(:ago AS INTERVAL), erase_from = NOW() AT TIME ZONE 'UTC' - CAST(:ago AS INTERVAL) + INTERVAL '30 days' WHERE id = :id", ['ago' => $ago, 'id' => $file->getId()->toRfc4122()]);
        self::em()->clear();
    }

    private function newEvent(): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
            'name' => 'Owambe',
            'type' => 'wedding',
            'startsAt' => '2030-06-12T16:00',
            'endsAt' => '2030-06-13T02:00',
            'timeZone' => 'Africa/Lagos',
            'currency' => 'NGN',
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function newEventWithARoom(): string
    {
        $event = $this->newEvent();
        $this->as($this->owner, 'POST', '/api/events/' . $event . '/seating-plan', ['roomName' => 'Main hall', 'widthCm' => 2000, 'lengthCm' => 1200]);
        self::assertSame(201, $this->statusCode());

        return $event;
    }

    private function plan(): string
    {
        return '/api/events/' . $this->eventId . '/seating-plan';
    }

    private function account(string $address): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Person', self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address, SeededRole $seeded, EventRole $on): User
    {
        $user = $this->account($address);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation->getId(), 'seededAs' => $seeded]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();
        self::onEvent($user, $this->eventId, $on);

        return $user;
    }

    /** @param array<string, mixed>|null $body
     * @return array<string, mixed> */
    private function as(User $user, string $method, string $path, ?array $body = null, ?string $ifMatch = null, ?string $callId = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            ...null === $ifMatch ? [] : ['HTTP_IF_MATCH' => $ifMatch],
            ...null === $callId ? [] : ['HTTP_ASSISTANT_CALL_ID' => $callId],
        ], content: null === $body ? null : Json\encode($body));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
