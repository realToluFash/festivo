<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Event\Cover\EventCoverEditor;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Enum\UploadPurpose;
use App\Storage\ObjectStore;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Imagick;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Encoding\Base64;
use Psl\Encoding\Hex;
use Psl\Hash;
use Psl\Json;
use Psl\Math;
use Psl\SecureRandom;
use Psl\Str;
use Psl\Str\Byte;
use Psl\Type;
use Psl\Vec;

final class EventCoverTest extends ApiTestCase
{
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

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

        $body = $this->as($this->owner, 'POST', $this->path('events'), [
            'name' => 'Owambe',
            'type' => 'wedding',
            'startsAt' => '2026-11-14T16:00',
            'endsAt' => '2026-11-15T02:00',
        ]);
        self::assertSame(201, $this->statusCode());
        $this->eventId = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    #[Test]
    public function anEventWithNoPhotoHasNoCoverSoItsTypeDefaultShows(): void
    {
        self::assertNull($this->cover($this->as($this->owner, 'GET', '/api/events/' . $this->eventId)));
    }

    #[Test]
    public function aPhotoIsStoredAtEverySizeWithoutItsGpsOrExif(): void
    {
        $original = self::photo(2400, 1600, withGps: true);
        self::assertArrayHasKey('exif:GPSLatitude', self::read($original)->getImageProperties('exif:*'), 'The photo carries no GPS for the test to see stripped');

        $cover = $this->cover($this->as($this->owner, 'PUT', $this->coverPath(), [
            'uploadKey' => $this->upload($original, 'image/jpeg'),
            'position' => 30,
            'description' => '  Ada and Tunde under the arch  ',
        ]));

        self::assertSame(200, $this->statusCode());
        self::assertNotNull($cover);
        self::assertSame(30, $cover['position']);
        self::assertSame('Ada and Tunde under the arch', $cover['description']);
        self::assertSame([640, 1280, 1920], Vec\map($cover['sizes'], static fn (array $size): int => $size['width']));

        foreach ($cover['sizes'] as $size) {
            $stored = $this->fetch($size['url']);
            $image = self::read($stored);

            self::assertSame('WEBP', $image->getImageFormat());
            self::assertSame($size['width'], $image->getImageWidth());
            self::assertSame([], $image->getImageProfiles('*', false), 'A stored size kept a metadata profile');
            self::assertSame([], $image->getImageProperties('exif:*'), 'A stored size kept EXIF');
            self::assertStringNotContainsString('Exif', $stored);
            self::assertStringNotContainsString('GPS', $stored);
        }
    }

    /** A browser that cannot show a HEIC is sent this instead (sc-13861); nothing is stored, so nothing is left to delete. */
    #[Test]
    public function aPreviewIsTheUploadAsAWebPCarriedInTheAnswerWithoutItsGpsOrExif(): void
    {
        $key = $this->upload(self::photo(2400, 1600, withGps: true), 'image/jpeg');

        $body = $this->as($this->owner, 'POST', $this->path('event-cover-uploads/preview'), ['uploadKey' => $key]);

        self::assertSame(200, $this->statusCode());
        $preview = Type\string()->coerce($body['preview'] ?? null);
        self::assertStringStartsWith('data:image/webp;base64,', $preview);
        $bytes = Base64\decode(Str\strip_prefix($preview, 'data:image/webp;base64,'));
        $image = self::read($bytes);
        self::assertSame('WEBP', $image->getImageFormat());
        self::assertSame(1280, $image->getImageWidth());
        self::assertSame([], $image->getImageProfiles('*', false), 'The preview kept a metadata profile');
        self::assertSame([], $image->getImageProperties('exif:*'), 'The preview kept EXIF');
        self::assertStringNotContainsString('GPS', $bytes);
        self::assertNotNull(self::service(ObjectStore::class)->uploadSize(UploadPurpose::EventCover, $key), 'The upload went before Use this photo could save it');
    }

    /** @return iterable<string, array{string, string}> */
    public static function refusedPreviews(): iterable
    {
        yield 'not a photo' => ['<?php echo 1;', 'JPEG, PNG, WebP or HEIC'];
        yield 'a JPEG cut off halfway' => [Byte\slice(self::photo(1600, 900), 0, 4000), 'JPEG, PNG, WebP or HEIC'];
    }

    #[Test]
    #[DataProvider('refusedPreviews')]
    public function aPreviewOfAnUnreadablePhotoIsRefusedWithTheSavesLineAndDeletesIt(string $bytes, string $line): void
    {
        $key = $this->upload($bytes, 'image/heic');

        $this->as($this->owner, 'POST', $this->path('event-cover-uploads/preview'), ['uploadKey' => $key]);

        self::assertSame(422, $this->statusCode());
        self::assertStringContainsString($line, $this->violations()['file'] ?? '');
        self::assertNull(self::service(ObjectStore::class)->uploadSize(UploadPurpose::EventCover, $key));
    }

    #[Test]
    public function anotherOrganisationsUploadIsNotPreviewed(): void
    {
        $theirs = Str\replace($this->upload(self::photo(1600, 900), 'image/jpeg'), $this->organisation->getId()->toRfc4122(), '0199f0aa-1111-7000-8000-000000000001');

        $this->as($this->owner, 'POST', $this->path('event-cover-uploads/preview'), ['uploadKey' => $theirs]);

        self::assertSame(422, $this->statusCode());
        self::assertArrayHasKey('uploadKey', $this->violations());
    }

    #[Test]
    public function aPngAndAWebPAreTakenToo(): void
    {
        $this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload(self::photo(1200, 675, format: 'png'), 'image/png'), 'position' => 50]);
        self::assertSame(200, $this->statusCode());

        $this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload(self::photo(1300, 800, format: 'webp'), 'image/webp'), 'position' => 50]);
        self::assertSame(200, $this->statusCode());
    }

    /** The image has no HEIC encoder to make one with, so this asserts the decoder a phone's photo needs is there. */
    #[Test]
    public function theImageReadsHeic(): void
    {
        self::assertContains('HEIC', Imagick::queryFormats('HEIC'));
    }

    /** @return iterable<string, array{string, int}> */
    public static function refusedBeforeUpload(): iterable
    {
        yield 'a GIF' => ['image/gif', 1000];
        yield 'a PDF' => ['application/pdf', 1000];
        yield 'over 15 MB' => ['image/jpeg', 15 * 1024 * 1024 + 1];
    }

    #[Test]
    #[DataProvider('refusedBeforeUpload')]
    public function aTypeOrSizeTheCoverDoesNotTakeIsRefusedBeforeItUploads(string $contentType, int $size): void
    {
        $this->as($this->owner, 'POST', $this->path('event-cover-uploads'), ['contentType' => $contentType, 'size' => $size, 'filename' => 'photo']);

        self::assertSame(422, $this->statusCode());
        self::assertArrayHasKey('file', $this->violations());
    }

    #[Test]
    public function anUploadLargerThanItsSignatureDeclaredIsRefusedAndDeleted(): void
    {
        $key = $this->upload(self::photo(1600, 900) . Str\repeat("\0", 15 * 1024 * 1024), 'image/jpeg', declaredSize: 1000);

        $this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $key, 'position' => 50]);

        self::assertSame(422, $this->statusCode());
        self::assertStringContainsString('15 MB', $this->violations()['file'] ?? '');
        self::assertNull(self::service(ObjectStore::class)->uploadSize(UploadPurpose::EventCover, $key));
    }

    #[Test]
    public function aCancelledUploadIsDeleted(): void
    {
        $key = $this->upload(self::photo(1600, 900, withGps: true), 'image/jpeg');

        $this->as($this->owner, 'DELETE', $this->path('event-cover-uploads'), ['uploadKey' => $key]);

        self::assertSame(204, $this->statusCode());
        self::assertNull(self::service(ObjectStore::class)->uploadSize(UploadPurpose::EventCover, $key));
    }

    #[Test]
    public function anotherOrganisationsUploadIsNotDiscarded(): void
    {
        $key = $this->upload(self::photo(1600, 900), 'image/jpeg');
        $theirs = Str\replace($key, $this->organisation->getId()->toRfc4122(), '0199f0aa-1111-7000-8000-000000000001');

        $this->as($this->owner, 'DELETE', $this->path('event-cover-uploads'), ['uploadKey' => $theirs]);

        self::assertSame(422, $this->statusCode());
        self::assertArrayHasKey('uploadKey', $this->violations());
    }

    /** @return iterable<string, array{int, int}> */
    public static function smallPhotos(): iterable
    {
        yield 'a portrait card 1080 across' => [1080, 1920];
        yield 'a small landscape' => [800, 450];
        yield 'a strip' => [12, 4000];
    }

    #[Test]
    #[DataProvider('smallPhotos')]
    public function aPhotoSmallerThan1200By675IsTakenAtThePreviewAndTheSaveAndStillMakesItsLinkCard(int $width, int $height): void
    {
        $preview = $this->as($this->owner, 'POST', $this->path('event-cover-uploads/preview'), ['uploadKey' => $this->upload(self::photo($width, $height), 'image/jpeg')]);
        self::assertSame([200, $width, $height], [$this->statusCode(), $preview['width'] ?? null, $preview['height'] ?? null]);

        $cover = $this->cover($this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload(self::photo($width, $height), 'image/jpeg'), 'position' => 50]));

        self::assertSame([200, $width, $height], [$this->statusCode(), $cover['width'] ?? null, $cover['height'] ?? null]);
        $card = self::read($this->fetch(self::service(ObjectStore::class)->publicUrl(EventCoverEditor::cardKey($this->photoKey()))));
        self::assertSame([1200, 675], [$card->getImageWidth(), $card->getImageHeight()]);
    }

    /** @return iterable<string, array{int, int, bool}> */
    public static function shapes(): iterable
    {
        yield 'a pixel off 16:9' => [1920, 1081, false];
        yield 'exactly 1% off' => [1616, 900, false];
        yield 'past 1% off' => [1617, 900, true];
        yield 'a portrait card' => [1080, 1920, true];
        yield 'a card wider than its largest copy' => [2000, 2800, true];
    }

    #[Test]
    #[DataProvider('shapes')]
    public function guestsOpenThePictureOnlyWhenThereIsMoreOfItThanTheFrame(int $width, int $height, bool $opens): void
    {
        $cover = $this->cover($this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload(self::photo($width, $height), 'image/jpeg'), 'position' => 50, 'guestsCanOpen' => true]));

        self::assertSame(200, $this->statusCode());
        self::assertSame($opens, $cover['guestsCanOpen'] ?? null);
        self::assertSame($opens, $this->cover($this->as($this->owner, 'GET', '/api/events/' . $this->eventId))['guestsCanOpen'] ?? null);
    }

    #[Test]
    public function theSwitchIsOffUntilTurnedOnKeptByASaveThatLeavesItOutAndOffAgainForANewPhoto(): void
    {
        self::assertFalse($this->portrait()['guestsCanOpen'] ?? null);
        self::assertTrue($this->cover($this->as($this->owner, 'PUT', $this->coverPath(), ['position' => 50, 'guestsCanOpen' => true]))['guestsCanOpen'] ?? null);
        self::assertTrue($this->cover($this->as($this->owner, 'PUT', $this->coverPath(), ['position' => 10]))['guestsCanOpen'] ?? null);
        self::assertFalse($this->portrait()['guestsCanOpen'] ?? null, 'a replacement starts off');
    }

    #[Test]
    public function aFailedSaveKeepsTheSwitchAsItWasSaved(): void
    {
        $this->portrait(guestsCanOpen: true);

        $this->as($this->owner, 'PUT', $this->coverPath(), ['position' => 50, 'description' => Str\repeat('a', 251), 'guestsCanOpen' => false]);

        self::assertSame(422, $this->statusCode());
        self::assertTrue($this->cover($this->as($this->owner, 'GET', '/api/events/' . $this->eventId))['guestsCanOpen'] ?? null);
    }

    /** @return iterable<string, array{array<string, mixed>, array<string, mixed>}> */
    public static function changedDetails(): iterable
    {
        yield 'the start' => [['startsAt' => '2026-11-14T17:00'], ['startsAt' => '2026-11-14T16:00']];
        yield 'the end' => [['endsAt' => '2026-11-15T03:00'], ['endsAt' => '2026-11-15T02:00']];
        yield 'the venue' => [['venue' => ['name' => 'The Landmark', 'address' => null]], ['venue' => null]];
    }

    /**
     * @param array<string, mixed> $change
     * @param array<string, mixed> $back
     */
    #[Test]
    #[DataProvider('changedDetails')]
    public function aCardIsOutOfDateWhileTheEventDiffersFromWhenItWasSaved(array $change, array $back): void
    {
        self::assertFalse($this->portrait(guestsCanOpen: true)['outOfDate'] ?? null);

        $this->edit($change);
        self::assertTrue($this->outOfDate());
        $this->as($this->owner, 'PUT', $this->coverPath(), ['position' => 50, 'guestsCanOpen' => false]);
        $this->as($this->owner, 'PUT', $this->coverPath(), ['position' => 50, 'guestsCanOpen' => true]);
        self::assertTrue($this->outOfDate(), 'off and on again still checks against the day it was saved');

        $this->edit($back);
        self::assertFalse($this->outOfDate());

        $this->edit($change);
        $this->portrait(guestsCanOpen: true);
        self::assertFalse($this->outOfDate(), 'a new photo is checked against the event as it now is');
    }

    #[Test]
    public function aCoverSavedBeforeItsSizeWasKeptIsMeasuredOnTheEventAndCheckedFromItsFirstOptIn(): void
    {
        $this->portrait();
        self::service(Connection::class)->executeStatement('UPDATE event_covers SET width = NULL, height = NULL, saved_starts_at = NULL, saved_ends_at = NULL');
        self::em()->clear();
        $this->edit(['startsAt' => '2026-11-14T17:00']);

        $cover = $this->cover($this->as($this->owner, 'GET', '/api/events/' . $this->eventId));
        self::assertSame([1080, 1920, false], [$cover['width'] ?? null, $cover['height'] ?? null, $cover['outOfDate'] ?? null]);
        self::assertSame(1080, self::service(Connection::class)->fetchOne('SELECT width FROM event_covers'));

        $this->as($this->owner, 'PUT', $this->coverPath(), ['position' => 50, 'guestsCanOpen' => true]);
        self::assertFalse($this->outOfDate());
        $this->edit(['startsAt' => '2026-11-14T18:00']);
        self::assertTrue($this->outOfDate());
    }

    #[Test]
    #[TestWith([null], 'missing')]
    #[TestWith(['not a picture'], 'damaged')]
    public function anEventWhoseCoverCannotBeReadStillOpens(?string $stored): void
    {
        $this->portrait();
        $key = EventCoverEditor::sizeKey($this->photoKey(), 'large');
        null === $stored ? self::service(ObjectStore::class)->unpublish($key) : self::service(ObjectStore::class)->publish($key, $stored, 'image/webp');
        self::service(Connection::class)->executeStatement('UPDATE event_covers SET width = NULL, height = NULL');
        self::em()->clear();

        $cover = $this->cover($this->as($this->owner, 'GET', '/api/events/' . $this->eventId));

        self::assertSame(200, $this->statusCode());
        self::assertNotNull($cover);
        self::assertNull($cover['width']);
    }

    /** @return iterable<string, array{string}> */
    public static function damagedJpegs(): iterable
    {
        $whole = self::photo(1600, 900);
        $scan = (Byte\search($whole, "\xFF\xDA") ?? 0) + 14;

        yield 'cut off after its header' => [Byte\slice($whole, 0, $scan + 6)];
        yield 'cut off halfway' => [Byte\slice($whole, 0, Byte\length($whole) >> 1)];
        yield 'a header and a noise body' => [Byte\slice($whole, 0, $scan) . self::noise(60_000)];
        yield 'a header and a noise body that ends as a JPEG ends' => [Byte\slice($whole, 0, $scan) . self::noise(60_000) . "\xFF\xD9"];
        yield 'a body holding a frame header that ends as a JPEG ends' => [Byte\slice($whole, 0, $scan) . Byte\replace(self::noise(60_000), "\xFF", "\x00") . "\xFF\xC0\x00\x02\xFF\xD9"];
    }

    /** The browser reads its size from the header and showed it as a grey box (qa2, #16039; Decided, 27 Oct). */
    #[Test]
    #[DataProvider('damagedJpegs')]
    public function aJpegWhosePictureIsCutOffOrNotPictureDataIsRefusedAtThePreviewAndTheSave(string $bytes): void
    {
        $this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload(self::photo(1600, 900), 'image/jpeg'), 'position' => 20]);
        $before = $this->cover($this->last());

        $this->as($this->owner, 'POST', $this->path('event-cover-uploads/preview'), ['uploadKey' => $this->upload($bytes, 'image/jpeg')]);
        self::assertSame(422, $this->statusCode());
        self::assertStringContainsString('JPEG, PNG, WebP or HEIC', $this->violations()['file'] ?? '');

        $this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload($bytes, 'image/jpeg'), 'position' => 50]);
        self::assertSame(422, $this->statusCode());
        self::assertStringContainsString('JPEG, PNG, WebP or HEIC', $this->violations()['file'] ?? '');
        self::assertSame($before, $this->cover($this->as($this->owner, 'GET', '/api/events/' . $this->eventId)));
    }

    /** @return iterable<string, array{string}> */
    public static function wholeJpegsAStrictReaderWarnsAbout(): iterable
    {
        $whole = self::photo(1600, 900);
        $scan = Byte\search($whole, "\xFF\xDA") ?? 0;

        yield 'padding between segments' => [Byte\slice($whole, 0, $scan) . "\0\0\0" . Byte\slice($whole, $scan)];
        yield 'no end marker' => [Byte\strip_suffix($whole, "\xFF\xD9")];
        yield 'bytes after the end' => [$whole . SecureRandom\bytes(512)];
    }

    #[Test]
    #[DataProvider('wholeJpegsAStrictReaderWarnsAbout')]
    public function aJpegWhoseWholePictureShowsIsTakenThoughAStrictReaderWarns(string $bytes): void
    {
        $this->as($this->owner, 'POST', $this->path('event-cover-uploads/preview'), ['uploadKey' => $this->upload($bytes, 'image/jpeg')]);
        self::assertSame(200, $this->statusCode());

        $this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload($bytes, 'image/jpeg'), 'position' => 50]);
        self::assertSame(200, $this->statusCode());
    }

    #[Test]
    public function aFileThatIsNotAnImageIsRefusedOnceItHasArrived(): void
    {
        $this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload('<?php echo 1;', 'image/jpeg'), 'position' => 50]);

        self::assertSame(422, $this->statusCode());
        self::assertArrayHasKey('file', $this->violations());
    }

    #[Test]
    public function anUploadKeyFromAnotherOrganisationIsNotRead(): void
    {
        $key = Str\replace($this->upload(self::photo(1600, 900), 'image/jpeg'), $this->organisation->getId()->toRfc4122(), '0199f0aa-1111-7000-8000-000000000001');

        $this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $key, 'position' => 50]);

        self::assertSame(422, $this->statusCode());
        self::assertArrayHasKey('uploadKey', $this->violations());
    }

    /** @return iterable<string, array{string}> */
    public static function descriptionsOver250Letters(): iterable
    {
        yield 'latin letters' => [Str\repeat('a', 251)];
        yield 'marked letters' => [Str\repeat("e\u{0323}\u{0300}", 251)];
        yield 'one letter of many marks' => ['a' . Str\repeat("\u{0301}", 1000)];
    }

    #[Test]
    #[DataProvider('descriptionsOver250Letters')]
    public function aDescriptionOver250CharactersIsRefused(string $description): void
    {
        $this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload(self::photo(1600, 900), 'image/jpeg'), 'position' => 50, 'description' => $description]);

        self::assertSame(422, $this->statusCode());
        self::assertSame(['description' => 'Shorten the description to 250 characters or fewer.'], $this->violations());
    }

    #[Test]
    public function aDescriptionOf250LettersWithADotAndAToneEachIsReadBackAsTyped(): void
    {
        $composed = Str\repeat("\u{1EB9}\u{0300}", 250);
        $decomposed = Str\repeat("e\u{0323}\u{0300}", 250);
        $this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload(self::photo(1600, 900), 'image/jpeg'), 'position' => 50, 'description' => $composed]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        foreach ([$decomposed, $composed] as $description) {
            $this->as($this->owner, 'PUT', $this->coverPath(), ['position' => 50, 'description' => $description]);
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
            self::assertSame($description, $this->cover($this->as($this->owner, 'GET', '/api/events/' . $this->eventId))['description'] ?? null);
        }
    }

    #[Test]
    public function aBlankDescriptionMarksThePhotoDecorative(): void
    {
        $cover = $this->cover($this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload(self::photo(1600, 900), 'image/jpeg'), 'position' => 50, 'description' => '   ']));

        self::assertNotNull($cover);
        self::assertNull($cover['description']);
    }

    #[Test]
    public function theSavedPhotoTakesANewPositionAndDescriptionWithoutANewUpload(): void
    {
        $first = $this->cover($this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload(self::photo(1600, 900), 'image/jpeg'), 'position' => 50]));
        $moved = $this->cover($this->as($this->owner, 'PUT', $this->coverPath(), ['position' => 90, 'description' => 'The arch']));

        self::assertSame(200, $this->statusCode());
        self::assertSame($first['sizes'] ?? null, $moved['sizes'] ?? null);
        self::assertSame([90, 'The arch'], [$moved['position'] ?? null, $moved['description'] ?? null]);
    }

    /** A guest's link shows it in a chat (sc-89272): the frame the host set, as a JPEG of at most 300 KB, made again when the frame moves and deleted with the photo. */
    #[Test]
    public function aSavedPhotoPublishesItsLinkCardAtItsFrame(): void
    {
        $this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload(self::halves(1600, 1800), 'image/jpeg'), 'position' => 0]);
        self::assertSame(200, $this->statusCode());
        $card = self::service(ObjectStore::class)->publicUrl(EventCoverEditor::cardKey($this->photoKey()));

        $top = self::read($this->fetch($card));
        self::assertSame(['JPEG', 1200, 675], [$top->getImageFormat(), $top->getImageWidth(), $top->getImageHeight()]);
        self::assertLessThanOrEqual(300_000, Str\Byte\length($this->fetch($card)));
        self::assertGreaterThan(0.9, $top->getImagePixelColor(600, 337)->getColorValue(Imagick::COLOR_RED), 'the top of the photo is red');

        $this->as($this->owner, 'PUT', $this->coverPath(), ['position' => 100]);
        self::assertSame(200, $this->statusCode());
        self::assertGreaterThan(0.9, self::read($this->fetch($card))->getImagePixelColor(600, 337)->getColorValue(Imagick::COLOR_BLUE), 'the bottom of the photo is blue');

        $this->as($this->owner, 'DELETE', $this->coverPath());
        self::assertSame(404, $this->statusOf($card));
    }

    #[Test]
    public function aPositionWithNoPhotoSavedOrOutsideZeroToAHundredIsRefused(): void
    {
        $this->as($this->owner, 'PUT', $this->coverPath(), ['position' => 50]);
        self::assertSame(422, $this->statusCode());
        self::assertArrayHasKey('uploadKey', $this->violations());

        $this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload(self::photo(1600, 900), 'image/jpeg'), 'position' => 101]);
        self::assertSame(422, $this->statusCode());
        self::assertArrayHasKey('position', $this->violations());
    }

    #[Test]
    public function removingThePhotoBringsBackTheDefaultAndDeletesWhatWasStored(): void
    {
        $cover = $this->cover($this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload(self::photo(1600, 900), 'image/jpeg'), 'position' => 50]));
        self::assertNotNull($cover);

        $this->as($this->owner, 'DELETE', $this->coverPath());

        self::assertSame(200, $this->statusCode());
        self::assertNull($this->cover($this->last()));
        foreach ($cover['sizes'] as $size) {
            self::assertSame(404, $this->statusOf($size['url']));
        }
    }

    /** Pausing is how somebody gets time to fix things, so the cover still changes (sc-3586). */
    #[Test]
    public function aPausedEventsCoverIsChanged(): void
    {
        $this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload(self::photo(1600, 900), 'image/jpeg'), 'position' => 50]);
        self::assertSame(200, $this->statusCode());
        self::service(Connection::class)->executeStatement("UPDATE events SET status = 'paused' WHERE id = :id", ['id' => $this->eventId]);

        $this->as($this->owner, 'PUT', $this->coverPath(), ['position' => 10]);

        self::assertSame(200, $this->statusCode());
        self::assertSame(10, $this->cover($this->as($this->owner, 'GET', '/api/events/' . $this->eventId))['position'] ?? null);
    }

    #[Test]
    public function aNewPhotoDeletesTheOneItReplaces(): void
    {
        $first = $this->cover($this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload(self::photo(1600, 900), 'image/jpeg'), 'position' => 50]));
        $this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload(self::photo(1700, 1000), 'image/jpeg'), 'position' => 50]);

        self::assertNotNull($first);
        self::assertSame(404, $this->statusOf($first['sizes'][0]['url']));
    }

    #[Test]
    public function onlySomeoneWhoManagesEventsChangesTheCover(): void
    {
        $reader = $this->member('reader@ire.events', SeededRole::Member, $this->eventId, EventRole::CanView);

        $this->as($reader, 'POST', $this->path('event-cover-uploads'), ['contentType' => 'image/jpeg', 'size' => 1000, 'filename' => 'photo.jpg']);
        self::assertSame(403, $this->statusCode());

        $this->portrait(guestsCanOpen: true);
        $this->as($reader, 'PUT', $this->coverPath(), ['position' => 50, 'guestsCanOpen' => false]);
        self::assertSame(403, $this->statusCode());
        self::assertTrue($this->cover($this->as($this->owner, 'GET', '/api/events/' . $this->eventId))['guestsCanOpen'] ?? null);

        $this->as($reader, 'DELETE', $this->coverPath());
        self::assertSame(403, $this->statusCode());

        $this->as($reader, 'DELETE', $this->path('event-cover-uploads'), ['uploadKey' => $this->upload(self::photo(1600, 900), 'image/jpeg')]);
        self::assertSame(403, $this->statusCode());

        $this->as($reader, 'POST', $this->path('event-cover-uploads/preview'), ['uploadKey' => $this->upload(self::photo(1600, 900), 'image/jpeg')]);
        self::assertSame(403, $this->statusCode());

        $coordinator = $this->member('coordinator@ire.events', SeededRole::Member, $this->eventId, EventRole::CanEdit);
        $this->as($coordinator, 'POST', $this->path('event-cover-uploads'), ['contentType' => 'image/jpeg', 'size' => 1000, 'filename' => 'photo.jpg']);
        self::assertSame(201, $this->statusCode(), 'a Member who edits an event uploads its photo');
        $this->as($coordinator, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload(self::photo(1600, 900), 'image/jpeg'), 'position' => 50]);
        self::assertSame(200, $this->statusCode());
    }

    #[Test]
    public function aChangeAndARemovalAreInTheAuditLog(): void
    {
        $this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload(self::photo(1600, 900), 'image/jpeg'), 'position' => 40, 'description' => 'The arch']);
        $this->as($this->owner, 'DELETE', $this->coverPath());

        $changed = self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => EventCoverEditor::CHANGED, 'subjectType' => 'Event']);
        $removed = self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => EventCoverEditor::REMOVED, 'subjectType' => 'Event']);

        self::assertInstanceOf(AuditEntry::class, $changed);
        self::assertSame([null, 40], $changed->getChanges()['position'] ?? null);
        self::assertSame([null, 'The arch'], $changed->getChanges()['description'] ?? null);
        self::assertInstanceOf(AuditEntry::class, $removed);
        self::assertSame([40, null], $removed->getChanges()['position'] ?? null);
    }

    #[Test]
    public function aCoverDoesNotMoveTheEventsVersion(): void
    {
        $this->as($this->owner, 'GET', '/api/events/' . $this->eventId);
        $tag = $this->client->getResponse()->headers->get('ETag');

        $this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload(self::photo(1600, 900), 'image/jpeg'), 'position' => 50]);
        $this->as($this->owner, 'GET', '/api/events/' . $this->eventId);

        self::assertSame($tag, $this->client->getResponse()->headers->get('ETag'));
    }

    #[Test]
    public function theListCarriesEachEventsCover(): void
    {
        $this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload(self::photo(1600, 900), 'image/jpeg'), 'position' => 50]);

        $listed = Type\vec(Type\shape(['cover' => Type\nullable(Type\shape(['position' => Type\int()], true))], true))->coerce($this->as($this->owner, 'GET', $this->path('events'))['events'] ?? null);

        self::assertSame(50, $listed[0]['cover']['position'] ?? null);
    }

    /** @return ?array<string, mixed> */
    private function portrait(?bool $guestsCanOpen = null): ?array
    {
        $cover = $this->cover($this->as($this->owner, 'PUT', $this->coverPath(), ['uploadKey' => $this->upload(self::photo(1080, 1920), 'image/jpeg'), 'position' => 50, 'guestsCanOpen' => $guestsCanOpen]));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $cover;
    }

    /** @param array<string, mixed> $change */
    private function edit(array $change): void
    {
        $this->as($this->owner, 'GET', '/api/events/' . $this->eventId);
        $this->as($this->owner, 'PATCH', '/api/events/' . $this->eventId, $change, (string) $this->client->getResponse()->headers->get('ETag'));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private function outOfDate(): ?bool
    {
        return $this->cover($this->as($this->owner, 'GET', '/api/events/' . $this->eventId))['outOfDate'] ?? null;
    }

    private function upload(string $bytes, string $contentType, ?int $declaredSize = null): string
    {
        $body = $this->as($this->owner, 'POST', $this->path('event-cover-uploads'), ['contentType' => $contentType, 'size' => $declaredSize ?? Str\Byte\length($bytes), 'filename' => 'photo']);
        self::assertSame(201, $this->statusCode());
        $upload = Type\shape(['url' => Type\string(), 'key' => Type\string()], true)->coerce($body['upload'] ?? null);

        $handle = \curl_init($upload['url']);
        \curl_setopt_array($handle, [\CURLOPT_CONNECT_TO => ['::storage:4566'],
            \CURLOPT_CUSTOMREQUEST => 'PUT',
            \CURLOPT_POSTFIELDS => $bytes,
            \CURLOPT_HTTPHEADER => ['Content-Type: ' . $contentType],
            \CURLOPT_RETURNTRANSFER => true,
            \CURLOPT_TIMEOUT => 30,
        ]);
        \curl_exec($handle);
        self::assertSame(200, \curl_getinfo($handle, \CURLINFO_HTTP_CODE));

        return $upload['key'];
    }

    private function fetch(string $url): string
    {
        $handle = \curl_init($url);
        \curl_setopt_array($handle, [\CURLOPT_CONNECT_TO => ['::storage:4566'], \CURLOPT_RETURNTRANSFER => true, \CURLOPT_TIMEOUT => 10]);
        $body = \curl_exec($handle);
        self::assertSame(200, \curl_getinfo($handle, \CURLINFO_HTTP_CODE));

        return Type\string()->assert($body);
    }

    private function statusOf(string $url): int
    {
        $handle = \curl_init($url);
        \curl_setopt_array($handle, [\CURLOPT_CONNECT_TO => ['::storage:4566'], \CURLOPT_NOBODY => true, \CURLOPT_RETURNTRANSFER => true, \CURLOPT_TIMEOUT => 10]);
        \curl_exec($handle);

        return (int) \curl_getinfo($handle, \CURLINFO_HTTP_CODE);
    }

    private static function halves(int $width, int $height): string
    {
        $image = new Imagick();
        $image->newImage($width, $height, 'blue');
        $red = new Imagick();
        $red->newImage($width, Math\div($height, 2), 'red');
        $image->compositeImage($red, Imagick::COMPOSITE_OVER, 0, 0);
        $image->setImageFormat('jpeg');

        return $image->getImageBlob();
    }

    private function photoKey(): string
    {
        return Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT photo_key FROM event_covers WHERE event_id = :id', ['id' => $this->eventId]));
    }

    private static function photo(int $width, int $height, bool $withGps = false, string $format = 'jpeg'): string
    {
        $image = new Imagick();
        $image->newImage($width, $height, 'skyblue');
        $image->setImageFormat($format);

        if ($withGps) {
            $image->profileImage('exif', self::exifWithGps());
        }

        return $image->getImageBlob();
    }

    /**
     * Fixed bytes: a random body is now and then walked as whole, so the refusal would only hold most runs (lead, PR #727).
     *
     * @param non-negative-int $length
     */
    private static function noise(int $length): string
    {
        $block = 'sc-3590';
        $noise = '';
        while (Byte\length($noise) < $length) {
            $block = Hex\decode(Hash\hash($block, Hash\Algorithm::Sha256));
            $noise .= $block;
        }

        return Byte\slice($noise, 0, $length);
    }

    private static function read(string $bytes): Imagick
    {
        $image = new Imagick();
        $image->readImageBlob($bytes);

        return $image;
    }

    private static function exifWithGps(): string
    {
        $short = static fn (int $value): string => \pack('v', $value);
        $long = static fn (int $value): string => \pack('V', $value);

        return "Exif\0\0"
            . 'II' . $short(42) . $long(8)
            . $short(1) . $short(0x8825) . $short(4) . $long(1) . $long(26) . $long(0)
            . $short(2)
            . $short(1) . $short(2) . $long(2) . "N\0\0\0"
            . $short(2) . $short(5) . $long(3) . $long(56)
            . $long(0)
            . $long(51) . $long(1) . $long(30) . $long(1) . $long(0) . $long(1);
    }

    private function coverPath(): string
    {
        return '/api/events/' . $this->eventId . '/cover';
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return ?array{position: int, description: ?string, sizes: list<array{width: int, url: string}>, width: ?int, height: ?int, guestsCanOpen: bool, outOfDate: bool}
     */
    private function cover(array $body): ?array
    {
        return Type\nullable(Type\shape([
            'position' => Type\int(),
            'description' => Type\nullable(Type\string()),
            'sizes' => Type\vec(Type\shape(['width' => Type\int(), 'url' => Type\string()])),
            'width' => Type\nullable(Type\int()),
            'height' => Type\nullable(Type\int()),
            'guestsCanOpen' => Type\bool(),
            'outOfDate' => Type\bool(),
        ]))->coerce(Type\shape(['cover' => Type\mixed()], true)->coerce($body['event'] ?? null)['cover']);
    }

    /** @return array<string, string> */
    private function violations(): array
    {
        $found = [];

        foreach (Type\vec(Type\shape(['propertyPath' => Type\string(), 'message' => Type\string()], true))->coerce($this->last()['violations'] ?? []) as $violation) {
            $found[$violation['propertyPath']] = $violation['message'];
        }

        return $found;
    }

    private function account(string $address): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Person', self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address, SeededRole $seeded, ?string $eventId = null, ?EventRole $on = null): User
    {
        $user = $this->account($address);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => $seeded]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();

        if (null !== $eventId && null !== $on) {
            self::onEvent($user, $eventId, $on);
        }

        return $user;
    }

    private function path(string $rest): string
    {
        return '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/' . $rest;
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(User $user, string $method, string $path, ?array $body = null, string $ifMatch = ''): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_IF_MATCH' => $ifMatch,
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
