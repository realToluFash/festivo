<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Messaging\Sms\EventSmsDestinations;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Entity\Guest;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\GuestInvitationMethod;
use App\Enum\NotificationAudienceKind;
use App\Enum\TextPayer;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingEmailSender;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\SecureRandom;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** sc-3971: the invitation goes when the host sends it, to the guests they choose, each with their own link, and each guest a channel sent it to becomes Invited. */
final class InvitationsTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const array NOT_YET_INVITED = [['type' => 'notInvited']];

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-11-21T13:20:00+00:00'));
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Person', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->setCredits(100000);
        $this->eventId = $this->live('Amara’s wedding');
    }

    #[Test]
    public function eachGuestGetsTheirOwnLinkAndAnswersAndBecomesInvitedByTheMessage(): void
    {
        $ada = $this->add('Ada', 'ada@example.test', companions: ['Kemi']);
        $bisi = $this->add('Bisi', 'bisi@example.test');
        $femi = $this->add('Femi', null);

        $sent = $this->send(['email']);
        $this->work();
        $emails = $this->emails();

        self::assertSame(['email' => 2], $sent['queued'], Json\encode($sent));
        self::assertSame(['ada@example.test', 'bisi@example.test'], Vec\sort(Vec\map($emails, static fn (array $one): string => (string) $one['recipient']->emailAddress)));

        foreach ([$ada => 'ada@example.test', $bisi => 'bisi@example.test'] as $id => $address) {
            $email = self::to($emails, $address);
            $token = (string) $this->guest($id)->getLinkToken();
            $others = Vec\filter([$ada, $bisi], static fn (string $other): bool => $other !== $id);

            foreach (['coming', 'notComing', 'maybe'] as $answer) {
                self::assertStringContainsString('/i/' . $token . '?answer=' . $answer, $email->body);
                self::assertStringContainsString('/i/' . $token . '?answer=' . $answer, (string) $email->html);
            }

            foreach ($others as $other) {
                self::assertStringNotContainsString((string) $this->guest($other)->getLinkToken(), $email->body . ($email->html ?? ''));
            }

            self::assertSame('Amara’s wedding: an invitation from Funmi Adeyemi', $email->subject);
            self::assertSame('Funmi Adeyemi via Soirely', $email->senderName);
            self::assertSame(GuestInvitationMethod::SoirelyMessage, $this->guest($id)->getInvitationMethod());
        }

        self::assertFalse($this->guest($femi)->isInvited(), 'a guest no channel reached stays Not yet invited');
        self::assertCount(2, $emails, 'the companion gets nothing');
        self::assertSame(['invitation'], Vec\map(self::rows($this->as('GET', $this->messages())['messages'] ?? null), static fn (array $row): mixed => $row['kind'] ?? null), 'the list names the invitation so its conversation is titled Invitation');
    }

    #[Test]
    public function theEmailNamesNoWebFontAndLoadsNothingAndItsTextPartCarriesEachAnswerUnderItsLabel(): void
    {
        $id = $this->add('Ada', 'ada@example.test');

        $this->send(['email']);
        $this->work();
        $email = self::to($this->emails(), 'ada@example.test');
        $html = (string) $email->html;
        $link = '/i/' . (string) $this->guest($id)->getLinkToken();

        self::assertStringNotContainsString('@font-face', $html);
        self::assertStringNotContainsString('<link', $html);
        self::assertStringNotContainsString('<img', $html);
        self::assertStringNotContainsString('url(', $html);
        self::assertStringNotContainsString('src=', $html);
        self::assertStringContainsString('font-family:Arial, Helvetica, sans-serif', $html);
        self::assertMatchesRegularExpression('~Yes, I\'ll be there\n\S+' . \preg_quote($link . '?answer=coming', '~') . '~', $email->body);
        self::assertMatchesRegularExpression('~Sorry, I can\'t\n\S+' . \preg_quote($link . '?answer=notComing', '~') . '~', $email->body);
        self::assertMatchesRegularExpression('~I\'m not sure yet\n\S+' . \preg_quote($link . '?answer=maybe', '~') . '~', $email->body);
    }

    #[Test]
    public function inARowEachAnswersEdgeStretchesToTheTallest(): void
    {
        $this->add('Ada', 'ada@example.test');

        $this->send(['email']);
        $this->work();
        $html = (string) self::to($this->emails(), 'ada@example.test')->html;

        self::assertMatchesRegularExpression('~\.answer \{[^}]*height: 1px !important;~', $html);
        self::assertStringContainsString('.answer-box { height: 100% !important; }', $html);
        self::assertSame(6, \substr_count($html, 'class="answer-box"'), 'each answer\'s table and its edged cell');
    }

    #[Test]
    public function theNoteIsKeptOnTheInvitationAndNeverTravelsByEmailOrText(): void
    {
        $this->add('Ada', 'ada@example.test', mobile: '+447700900123');
        $note = "Dress code: {colours} of the sunset.\nhttps://example.test/dress";

        $sent = $this->send(['email', 'sms'], note: '  ' . $note . '  ');
        $this->work();

        self::assertSame($note, self::service(Connection::class)->fetchOne('SELECT body FROM guest_messages WHERE id = ?', [$sent['id']]));
        self::assertStringNotContainsString('sunset', self::to($this->emails(), 'ada@example.test')->body . (self::to($this->emails(), 'ada@example.test')->html ?? ''));
        self::assertStringNotContainsString('sunset', Str\join(Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $one): string => $one['body']), "\n"));
    }

    #[Test]
    public function onlyInvitationRecipientsSeeEachNoteInFullAndInSendOrder(): void
    {
        $ada = $this->add('Ada', 'ada@example.test');
        $bisi = $this->add('Bisi', 'bisi@example.test');
        $note = "Use the side door.\nhttps://example.test/map";
        $first = $this->send(['email'], note: $note, audience: 'chosen', guestIds: [$ada]);
        $this->work();

        self::mockTime(new DateTimeImmutable('2026-11-21T14:20:00+00:00'));
        $long = Str\repeat('a', 10000);
        $again = $this->send(['email'], note: $long, audience: 'chosen', guestIds: [$ada]);
        $this->send(['email'], audience: 'chosen', guestIds: [$ada, $bisi]);

        self::assertSame([
            [$first['id'], 'invitation', '2026-11-21T13:20:00+00:00', $note],
            [$again['id'], 'invitation', '2026-11-21T14:20:00+00:00', $long],
        ], $this->pageNotes($ada));
        self::assertSame([], $this->pageNotes($bisi));
    }

    #[Test]
    public function aBlankNoteSendsTheInvitationWithNoNote(): void
    {
        $this->add('Ada', 'ada@example.test');

        $sent = $this->send(['email'], note: "  \n ");

        self::assertSame('', self::service(Connection::class)->fetchOne('SELECT body FROM guest_messages WHERE id = ?', [$sent['id']]));
    }

    #[Test]
    public function aNoteOfTenThousandCharactersGoesAndOneMoreIsRefusedNamingTheNote(): void
    {
        $this->add('Ada', 'ada@example.test');

        $this->send(['email'], note: Str\repeat('a', 10000));
        $refused = $this->as('POST', $this->messages(), ['kind' => 'invitation', 'audience' => 'conditions', 'conditions' => self::NOT_YET_INVITED, 'channels' => ['email'], 'note' => Str\repeat('a', 10001), 'again' => true]);

        self::assertSame(422, $this->statusCode(), Json\encode($refused));
        self::assertSame([['note', 'Shorten the note to 10,000 characters or fewer.']], Vec\map(self::rows($refused['violations'] ?? null), static fn (array $one): array => [$one['propertyPath'], $one['message']]));
    }

    #[Test]
    public function anInvitationCannotBeScheduled(): void
    {
        $this->add('Ada', 'ada@example.test');

        $later = $this->as('POST', $this->messages(), ['kind' => 'invitation', 'audience' => 'conditions', 'conditions' => self::NOT_YET_INVITED, 'channels' => ['email'], 'goes' => 'later', 'at' => '2026-11-30T10:00:00+00:00']);
        self::assertSame(422, $this->statusCode(), Json\encode($later));
        self::assertSame(['goes'], Vec\map(self::rows($later['violations'] ?? null), static fn (array $one): mixed => $one['propertyPath']));
    }

    #[Test]
    public function whenNobodyCanBeReachedNothingIsSentAndTheReasonNamesEachGuest(): void
    {
        $this->add('Femi', null);
        $this->add('Gbenga', null);

        $check = $this->as('POST', $this->messages() . '/check', ['kind' => 'invitation', 'audience' => 'conditions', 'conditions' => self::NOT_YET_INVITED, 'channels' => ['email', 'sms']]);
        self::assertSame(422, $this->statusCode(), Json\encode($check));
        $refused = $this->as('POST', $this->messages(), ['kind' => 'invitation', 'audience' => 'conditions', 'conditions' => self::NOT_YET_INVITED, 'channels' => ['email', 'sms']]);

        self::assertSame(422, $this->statusCode());
        self::assertSame([['propertyPath' => 'audience', 'message' => 'None of the 2 guests can be reached. Add an email address or a mobile number for them in Guests.', 'code' => 'invitation_unreachable']], $refused['violations'] ?? null, Json\encode($refused));
        self::assertSame(2, $refused['count'] ?? null);
        self::assertSame(['Femi', 'Gbenga'], Vec\sort(Vec\map(self::rows($refused['guests'] ?? null), static fn (array $one): mixed => $one['name'])));
        self::assertSame(0, (int) self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM guest_messages'));
    }

    #[Test]
    public function closedSmsDestinationsRefuseAnInvitationOnCheckAndAfterAnOpenCheck(): void
    {
        $tola = $this->add('Tola', null, mobile: '+2348031234567');
        $ryan = $this->add('Ryan', null, mobile: '+12025550123');
        $body = ['kind' => 'invitation', 'audience' => 'conditions', 'conditions' => self::NOT_YET_INVITED, 'channels' => ['email', 'sms']];

        $this->closeSmsDestinations('US');
        $check = $this->as('POST', $this->messages() . '/check', $body);
        self::assertSame([200, 1], [$this->statusCode(), $check['toldByTexts']], Json\encode($check));

        $this->closeSmsDestinations('US,NG');
        foreach ([$this->messages() . '/check', $this->messages()] as $path) {
            $refusal = $this->as('POST', $path, [...$body, 'rates' => $check['rates']]);
            self::assertSame(422, $this->statusCode(), Json\encode($refusal));
            self::assertSame(2, $refusal['count']);
            $guests = Vec\sort_by(self::rows($refusal['guests'] ?? null), static fn (array $guest): string => Type\string()->coerce($guest['name']));
            self::assertSame(['Ryan', 'Tola'], Vec\map($guests, static fn (array $guest): mixed => $guest['name']));
            self::assertContains(['channel' => 'sms', 'reason' => 'sms_destination_unavailable', 'country' => 'US'], self::rows($guests[0]['reasons'] ?? null));
            self::assertContains(['channel' => 'sms', 'reason' => 'sms_destination_unavailable', 'country' => 'NG'], self::rows($guests[1]['reasons'] ?? null));
        }

        self::assertSame(0, (int) self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM guest_messages'));
        self::em()->clear();
        self::assertFalse($this->guest($tola)->isInvited());
        self::assertFalse($this->guest($ryan)->isInvited());
    }

    private function closeSmsDestinations(string $countries): void
    {
        self::$kernel?->shutdown();
        self::$kernel?->boot();
        self::getContainer()->set(EventSmsDestinations::class, new EventSmsDestinations($countries));
    }

    #[Test]
    public function guestsAlreadyInvitedAreNamedAndLeftOutUnlessSentAgain(): void
    {
        $ada = $this->add('Ada', 'ada@example.test');
        $this->add('Bisi', 'bisi@example.test');
        $this->markInvited($ada);

        $leftOut = $this->check(['email'], audience: 'all');
        $again = $this->check(['email'], audience: 'all', again: true);

        self::assertSame([1, true], [$leftOut['people'], $leftOut['alreadyInvitedChoice']], Json\encode($leftOut));
        self::assertSame([['Ada', 'inPerson', 'Person']], Vec\map(self::rows($leftOut['alreadyInvited']), static fn (array $one): array => [$one['name'], $one['how'], $one['by']]));
        self::assertSame(2, $again['people']);

        $this->send(['email'], audience: 'all');
        $this->work();

        self::assertSame(['bisi@example.test'], Vec\map($this->emails(), static fn (array $one): string => (string) $one['recipient']->emailAddress));
    }

    #[Test]
    public function whenEveryoneAlreadyHasTheirInvitationTheCheckOffersNoChoiceAndSendSendsItAgain(): void
    {
        $ada = $this->add('Ada', 'ada@example.test');
        $this->markInvited($ada);

        $check = $this->check(['email'], audience: 'chosen', guestIds: [$ada]);
        $sent = $this->send(['email'], audience: 'chosen', guestIds: [$ada]);

        self::assertSame([1, false], [$check['people'], $check['alreadyInvitedChoice']], Json\encode($check));
        self::assertSame(['email' => 1], $sent['queued']);
    }

    #[Test]
    public function chosenGuestsWithSomeAlreadyInvitedAreAskedAboutAndNobodyUnchosenIsInvited(): void
    {
        $ada = $this->add('Ada', 'ada@example.test');
        $bisi = $this->add('Bisi', 'bisi@example.test');
        $cara = $this->add('Cara', 'cara@example.test');
        $this->markInvited($ada);

        $leftOut = $this->check(['email'], audience: 'chosen', guestIds: [$ada, $bisi]);
        $again = $this->check(['email'], audience: 'chosen', guestIds: [$ada, $bisi], again: true);

        self::assertSame([1, true], [$leftOut['people'], $leftOut['alreadyInvitedChoice']], Json\encode($leftOut));
        self::assertSame(['Ada'], Vec\map(self::rows($leftOut['alreadyInvited']), static fn (array $one): mixed => $one['name']));
        self::assertSame(2, $again['people']);

        $this->send(['email'], audience: 'chosen', guestIds: [$ada, $bisi]);
        $this->work();

        self::assertSame(['bisi@example.test'], Vec\map($this->emails(), static fn (array $one): string => (string) $one['recipient']->emailAddress));
        self::assertTrue($this->guest($bisi)->isInvited());
        self::assertFalse($this->guest($cara)->isInvited());
    }

    #[Test]
    public function aSendRetriedWithItsKeyAfterItsAnswerWasLostInvitesNobodyTwice(): void
    {
        $this->add('Ada', 'ada@example.test');
        $key = SecureRandom\string(16);

        $first = $this->send(['email'], key: $key);
        $second = $this->send(['email'], key: $key);
        $this->work();

        self::assertSame($first['id'], $second['id']);
        self::assertCount(1, $this->emails());
    }

    #[Test]
    public function theTextGoesBySoirelysRulesForEveryText(): void
    {
        $uk = $this->add('Uche', null, mobile: '+447700900123');
        $ng = $this->add('Ngozi', null, mobile: '+2348031234567');

        $this->send(['sms']);
        $this->work();
        $texts = self::service(RecordingTextMessageSender::class)->sent;
        $toUk = self::text($texts, '+447700900123');
        $toNg = self::text($texts, '+2348031234567');
        self::assertSame([TextPayer::Organisation, TextPayer::Organisation], Vec\map($texts, static fn (array $text): TextPayer => $text['payer']), 'from the events account (sc-556)');

        self::assertStringStartsWith('Funmi Adeyemi: Uche, you\'re invited to Amara\'s wedding on December 12, 2026. Please reply by December 1, 2026 at ', $toUk);
        self::assertStringEndsWith("\nReply STOP to opt out.", $toUk);
        self::assertStringNotContainsString('’', $toUk);
        self::assertMatchesRegularExpression('~\nStop texts: \S+$~', $toNg);
        self::assertStringNotContainsString('Reply STOP', $toNg);
        self::assertTrue($this->guest($uk)->isInvited());
        self::assertTrue($this->guest($ng)->isInvited());

        $this->send(['sms'], audience: 'chosen', guestIds: [$uk]);
        $this->work();
        $again = Vec\filter(self::service(RecordingTextMessageSender::class)->sent, static fn (array $one): bool => '+447700900123' === $one['to']);

        self::assertCount(2, $again);
        self::assertStringNotContainsString('STOP', $again[1]['body'], 'a number the organisation has texted before gets no stop line');
    }

    #[Test]
    public function aSpanishGuestsTextGivesTheDateWithNoWeekday(): void
    {
        $id = $this->add('Elena', null, mobile: '+447700900456');
        self::em()->clear();
        $this->guest($id)->setLanguage('es');
        self::em()->flush();

        $this->send(['sms']);
        $this->work();

        self::assertStringContainsString('12 de diciembre de 2026', self::text(self::service(RecordingTextMessageSender::class)->sent, '+447700900456'));
        self::assertStringNotContainsString('sábado', self::text(self::service(RecordingTextMessageSender::class)->sent, '+447700900456'));
    }

    #[Test]
    public function thePreviewAndTheCreditsCountTheLineEachGuestWillGet(): void
    {
        $uk = $this->add('Uche', null, mobile: '+447700900123');
        $ng = $this->add('Ngozi', null, mobile: '+2348031234567');

        $first = $this->smsPreview($uk);
        $stopLink = $this->smsPreview($ng);
        $this->send(['sms'], audience: 'chosen', guestIds: [$uk]);
        $this->work();
        $later = $this->smsPreview($uk);

        self::assertStringEndsWith("\nReply STOP to opt out.", (string) $first['text']);
        self::assertTrue($first['firstText']);
        self::assertMatchesRegularExpression('~\nStop texts: \S+$~', (string) $stopLink['text']);
        self::assertFalse($later['firstText']);
        self::assertStringNotContainsString('STOP', (string) $later['text']);
        self::assertGreaterThan($later['characters'], $first['characters']);
    }

    /** @return array<string, mixed> */
    private function smsPreview(string $guestId): array
    {
        $preview = $this->as('GET', $this->messages() . '/preview/' . $guestId . '?kind=invitation');
        self::assertSame(200, $this->statusCode(), Json\encode($preview));

        return Vec\values(Vec\filter(self::rows($preview['notices'] ?? null), static fn (array $one): bool => 'sms' === $one['channel']))[0] ?? self::fail('no text in the preview');
    }

    /**
     * @param list<string> $channels
     * @param list<string> $guestIds
     */
    private function check(array $channels, string $audience = 'conditions', array $guestIds = [], bool $again = false): array
    {
        $check = $this->as('POST', $this->messages() . '/check', ['kind' => 'invitation', ...$this->audience($audience, $guestIds), 'channels' => $channels, 'again' => $again]);
        self::assertSame(200, $this->statusCode(), Json\encode($check));

        return $check;
    }

    /**
     * @param list<string> $channels
     * @param list<string> $guestIds
     */
    private function send(array $channels, ?string $note = null, string $audience = 'conditions', array $guestIds = [], ?string $key = null): array
    {
        $sent = $this->as('POST', $this->messages(), ['kind' => 'invitation', ...$this->audience($audience, $guestIds), 'channels' => $channels, 'note' => $note], $key);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));

        return $sent;
    }

    /**
     * @param list<string> $guestIds
     *
     * @return array<string, mixed>
     */
    private function audience(string $audience, array $guestIds): array
    {
        return match ($audience) {
            'conditions' => ['audience' => 'conditions', 'conditions' => self::NOT_YET_INVITED],
            'chosen' => ['audience' => 'chosen', 'guestIds' => $guestIds],
            default => ['audience' => $audience],
        };
    }

    /** @return list<array{mixed, mixed, mixed, mixed}> */
    private function pageNotes(string $guest): array
    {
        $link = $this->as('GET', '/api/events/' . $this->eventId . '/guests/' . $guest . '/link');
        $token = Str\after(Type\string()->coerce($link['url'] ?? null), '/i/') ?? self::fail('no token');
        $this->client->jsonRequest('POST', '/api/guest-links/page', ['token' => $token]);
        self::assertSame(200, $this->statusCode());

        $page = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode((string) $this->client->getResponse()->getContent()));

        return Vec\map(self::rows($page['hostMessages'] ?? null), static fn (array $entry): array => [$entry['id'], $entry['kind'], $entry['at'], $entry['text']]);
    }

    private function messages(): string
    {
        return '/api/events/' . $this->eventId . '/messages';
    }

    private function work(): void
    {
        $worker = self::service(NotificationWorker::class);
        $steps = 0;

        while ($steps < 50 && $worker->step()) {
            ++$steps;
        }

        self::em()->clear();
    }

    /** @return list<array{delivery: string, recipient: Recipient, notification: RenderedNotification}> */
    private function emails(): array
    {
        return Vec\filter(self::service(RecordingEmailSender::class)->sent, static fn (array $sent): bool => NotificationAudienceKind::Guest === $sent['recipient']->kind);
    }

    /** @param list<array{delivery: string, recipient: Recipient, notification: RenderedNotification}> $emails */
    private static function to(array $emails, string $address): RenderedNotification
    {
        foreach ($emails as $email) {
            if ($address === $email['recipient']->emailAddress) {
                return $email['notification'];
            }
        }

        self::fail('No email to ' . $address);
    }

    /** @param list<array<string, mixed>> $texts */
    private static function text(array $texts, string $number): string
    {
        $to = Vec\filter($texts, static fn (array $one): bool => $number === $one['to']);

        return Iter\is_empty($to) ? self::fail('No text to ' . $number) : Type\string()->coerce($to[0]['body']);
    }

    /** @return list<array<string, mixed>> */
    private static function rows(mixed $rows): array
    {
        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($rows);
    }

    /** @param list<string> $companions */
    private function add(string $name, ?string $email, ?string $mobile = null, array $companions = []): string
    {
        $body = $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name, 'email' => $email, 'companions' => Vec\map($companions, static fn (string $companion): array => ['fullName' => $companion])]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];

        if (null !== $mobile) {
            self::em()->clear();
            $this->guest($id)->setMobile($mobile);
            self::em()->flush();
        }

        self::em()->clear();

        return $id;
    }

    private function markInvited(string $guestId): void
    {
        $this->as('PUT', '/api/events/' . $this->eventId . '/guests/' . $guestId . '/invitation', ['how' => 'inPerson']);
        self::assertContains($this->statusCode(), [200, 204]);
        self::em()->clear();
    }

    private function guest(string $id): Guest
    {
        return self::em()->find(Guest::class, $id) ?? self::fail('no guest');
    }

    private function setCredits(int $credits): void
    {
        self::em()->getConnection()->executeStatement(
            'UPDATE billing_accounts SET credit_balance = ? WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$credits, $this->organisation->getId()->toRfc4122()],
        );
    }

    private function live(string $name): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => $name, 'type' => 'wedding', 'startsAt' => '2026-12-12T16:00', 'endsAt' => '2026-12-13T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts, reply_by = :replyBy WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'replyBy' => '2026-12-01', 'id' => $id]);
        $this->as('POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode());

        return $id;
    }

    /** @param array<string, mixed>|null $body */
    private function as(string $method, string $path, ?array $body = null, ?string $key = null): array
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            'HTTP_IDEMPOTENCY_KEY' => $key ?? SecureRandom\string(16),
        ], content: null === $body ? null : Json\encode($body));
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
