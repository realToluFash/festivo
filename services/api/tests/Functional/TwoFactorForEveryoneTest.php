<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\SignInRules\SignInRulesNotice;
use App\Domain\Organisation\SignInRules\TwoFactorHolds;
use App\Domain\User\Mail\UserMailer;
use App\Domain\User\TokenIssuer;
use App\Domain\User\TwoFactor\SecretBox;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\EmailDomain;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\TwoFactorFactor;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\IdentityProvider;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use DateTimeZone;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use stdClass;
use Symfony\Component\Clock\Clock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Mime\Email;
use Symfony\Contracts\Translation\TranslatorInterface;

/** sc-609: an organisation that requires two-factor of everyone, with 7 days to turn it on. */
final class TwoFactorForEveryoneTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    /** @mago-expect lint:no-literal-password */
    private const string SECRET = 'JBSWY3DPEHPK3PXP';

    private User $owner;

    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        $this->owner = $this->account('folake@ire.events', 'Folake Adeyemi');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
    }

    #[Test]
    public function switchingItOnIsRefusedToSomebodyWithoutTwoFactorAndChangesNothing(): void
    {
        $this->member('bisi@ire.events', 'Bisi Adeyemi', SeededRole::Member);

        $body = $this->set(['everyoneNeedsTwoFactor' => true]);

        self::assertSame(409, $this->statusCode(), Json\encode($body));
        self::assertSame(ErrorCode::TwoFactorOff->type(), $body['type'] ?? null);
        self::assertFalse($this->as($this->owner, 'GET', $this->path())['everyoneNeedsTwoFactor'] ?? null);
        self::assertNull(self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => 'sign_in_rules.changed']));
        self::assertSame([], $this->mails());
    }

    #[Test]
    public function switchingItOnEmailsEveryMemberWithoutTwoFactorTheDeadline(): void
    {
        self::mockTime('2026-10-24 13:20:59 UTC');
        $this->member('bisi@ire.events', 'Bisi Adeyemi', SeededRole::Member);
        $tope = $this->member('tope@ire.events', 'Tope Bello', SeededRole::Member);
        $this->turnOnTwoFactor($tope);
        $this->turnOnTwoFactor($this->owner);

        $body = $this->set(['everyoneNeedsTwoFactor' => true]);

        self::assertSame(200, $this->statusCode(), Json\encode($body));
        self::assertTrue($body['everyoneNeedsTwoFactor'] ?? null);
        self::assertSame(['Bisi Adeyemi'], Vec\map(
            Type\shape(['named' => Type\vec(Type\shape(['name' => Type\string()], true))], true)->coerce($body['withoutTwoFactor'] ?? null)['named'],
            static fn (array $member): string => $member['name'],
        ));
        $mails = $this->mails();
        self::assertSame(['bisi@ire.events'], Vec\map($mails, static fn (Email $mail): string => $mail->getTo()[0]->getAddress()));
        $deadline = Type\shape(['at' => Type\string(), 'written' => Type\string()], true)->coerce($body['twoFactorDeadline'] ?? null);
        self::assertStringContainsString('Ìrè Events', (string) $mails[0]->getSubject());
        self::assertStringContainsString($deadline['written'], (string) $mails[0]->getSubject());
        self::assertSame(
            '2026-10-31 13:20:59 UTC',
            new DateTimeImmutable($deadline['at'])->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s T'),
        );
    }

    /** @return iterable<string, array{string, string}> */
    public static function lagosAndLondon(): iterable
    {
        yield 'a member in Lagos' => ['Africa/Lagos', 'Saturday 31 Oct at 14:20 GMT+1'];
        yield 'a member in London' => ['Europe/London', 'Saturday 31 Oct at 13:20 GMT'];
    }

    #[Test]
    #[DataProvider('lagosAndLondon')]
    public function theDueEmailGivesTheDeadlineInTheMembersZoneEverywhereItAppears(string $zone, string $written): void
    {
        self::mockTime('2026-10-24 13:20:00 UTC');
        $bisi = $this->member('bisi@ire.events', 'Bisi Adeyemi', SeededRole::Member);
        $this->zone($bisi, $zone);
        $this->turnOnTwoFactor($this->owner);

        $this->set(['everyoneNeedsTwoFactor' => true]);

        $mails = $this->mails();
        self::assertCount(1, $mails);
        self::assertStringContainsString('Ìrè Events', (string) $mails[0]->getSubject());
        self::assertStringContainsString($written, (string) $mails[0]->getSubject());
        $paragraphs = Str\split((string) $mails[0]->getTextBody(), "\n\n");
        self::assertSame([
            "Ìrè Events now requires two-factor for everyone in it. You have until {$written} to turn it on. After that, you can't open anything in Ìrè Events until it's on. Your other organisations and your access to single events are not affected.",
            "Two-factor asks for a code from an authenticator app when you sign in, so a stolen password isn't enough on its own. You turn it on once, and it covers every organisation that requires it.",
            "Organisation: Ìrè Events\nRequired from: {$written}\nYour account: bisi@ire.events",
        ], Vec\take($paragraphs, 3));
        self::assertMatchesRegularExpression('~^Turn on two-factor: https?://\S+/app/account/security$~', $paragraphs[3] ?? '');
        self::assertSame(['--', "You're getting this because you're a member of Ìrè Events."], Vec\slice($paragraphs, 4));
    }

    #[Test]
    public function aMemberWithoutTwoFactorIsShownTheDeadlineAndOneWithItIsNot(): void
    {
        $bisi = $this->member('bisi@ire.events', 'Bisi Adeyemi', SeededRole::Member);
        $this->turnOnTwoFactor($this->owner);
        $this->set(['everyoneNeedsTwoFactor' => true]);

        $due = Type\shape(['at' => Type\string(), 'written' => Type\string(), 'overdue' => Type\bool()], true)->coerce($this->standingOf($bisi)['twoFactorDue']);

        self::assertFalse($due['overdue']);
        self::assertNull($this->standingOf($this->owner)['twoFactorDue']);
    }

    #[Test]
    public function aMemberWithoutTwoFactorIsHeldBackOnceTheSevenDaysAreOver(): void
    {
        $bisi = $this->member('bisi@ire.events', 'Bisi Adeyemi', SeededRole::Admin);
        $this->turnOnTwoFactor($this->owner);
        $this->set(['everyoneNeedsTwoFactor' => true]);

        self::mockTime('+167 hours');
        $this->as($bisi, 'GET', $this->path());
        self::assertSame(200, $this->statusCode(), 'within the 7 days everything works');

        self::mockTime('+2 hours');
        $body = $this->as($bisi, 'GET', $this->path());
        self::assertSame(403, $this->statusCode(), Json\encode($body));
        self::assertSame(ErrorCode::OrganisationTwoFactorOverdue->type(), $body['type'] ?? null);
        self::assertTrue(Type\shape(['overdue' => Type\bool()], true)->coerce($this->standingOf($bisi)['twoFactorDue'])['overdue'], 'the organisation is still listed, to show why');

        $this->turnOnTwoFactor($bisi);
        $this->as($bisi, 'GET', $this->path());
        self::assertSame(200, $this->statusCode(), 'turning it on lets them back in on the next request');
    }

    #[Test]
    public function aGoogleSessionIsHeldBackTheSameAsAPasswordOne(): void
    {
        $bisi = $this->member('bisi@ire.events', 'Bisi Adeyemi', SeededRole::Member);
        $this->turnOnTwoFactor($this->owner);
        $this->set(['everyoneNeedsTwoFactor' => true]);
        $google = self::service(TokenIssuer::class)->issueFor($this->fresh($bisi), null, IdentityProvider::Google);
        self::em()->flush();

        self::mockTime('+8 days');
        $this->client->request('GET', $this->path(), server: ['HTTP_AUTHORIZATION' => 'Bearer ' . $google->accessToken]);

        self::assertSame(ErrorCode::OrganisationTwoFactorOverdue->type(), $this->last()['type'] ?? null);
    }

    #[Test]
    public function heldBackInOneOrganisationLeavesTheOthersUntouched(): void
    {
        $bisi = $this->member('bisi@ire.events', 'Bisi Adeyemi', SeededRole::Member);
        $other = $this->account('ada@lumen.studio', 'Ada Okoye');
        $lumen = self::service(OrganisationFounder::class)->found($other, 'Studio Lumen', 'GB', 'Europe/London');
        self::em()->flush();
        $this->join($bisi, $lumen, SeededRole::Member);
        $this->turnOnTwoFactor($this->owner);
        $this->set(['everyoneNeedsTwoFactor' => true]);

        self::mockTime('+8 days');

        $this->as($bisi, 'GET', $this->path());
        self::assertSame(403, $this->statusCode());
        $this->as($bisi, 'GET', '/api/orgs/' . $lumen->getId()->toRfc4122() . '/sign-in-rules');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    #[Test]
    public function oneSetUpSatisfiesEveryOrganisationThatRequiresIt(): void
    {
        $bisi = $this->member('bisi@ire.events', 'Bisi Adeyemi', SeededRole::Member);
        $other = $this->account('ada@lumen.studio', 'Ada Okoye');
        $lumen = self::service(OrganisationFounder::class)->found($other, 'Studio Lumen', 'GB', 'Europe/London');
        self::em()->flush();
        $this->join($bisi, $lumen, SeededRole::Member);
        $this->turnOnTwoFactor($this->owner);
        $this->turnOnTwoFactor($other);
        $this->set(['everyoneNeedsTwoFactor' => true]);
        $this->as($other, 'PATCH', '/api/orgs/' . $lumen->getId()->toRfc4122() . '/sign-in-rules', ['everyoneNeedsTwoFactor' => true]);

        self::mockTime('+8 days');
        $this->turnOnTwoFactor($bisi);

        $this->as($bisi, 'GET', $this->path());
        self::assertSame(200, $this->statusCode());
        $this->as($bisi, 'GET', '/api/orgs/' . $lumen->getId()->toRfc4122() . '/sign-in-rules');
        self::assertSame(200, $this->statusCode());
    }

    #[Test]
    public function turningTwoFactorOffIsRefusedWhileAnOrganisationRequiresIt(): void
    {
        $this->turnOnTwoFactor($this->owner);
        $this->set(['everyoneNeedsTwoFactor' => true]);

        $body = $this->as($this->owner, 'POST', '/api/auth/two-factor/disable', ['code' => '000000']);

        self::assertSame(409, $this->statusCode(), Json\encode($body));
        self::assertSame(ErrorCode::TwoFactorKeptByRule->type(), $body['type'] ?? null);
        self::assertSame('Ìrè Events', $body['organisation'] ?? null);
        self::assertNotNull(self::em()->getRepository(TwoFactorFactor::class)->findOneBy(['user' => $this->owner->getId()]));
    }

    #[Test]
    public function aNewMemberHasSevenDaysFromJoining(): void
    {
        $this->turnOnTwoFactor($this->owner);
        $this->set(['everyoneNeedsTwoFactor' => true]);

        self::mockTime('+5 days');
        $chidi = $this->member('chidi@ire.events', 'Chidi Okoro', SeededRole::Member);

        self::mockTime('+6 days');
        $this->as($chidi, 'GET', $this->path());
        self::assertSame(200, $this->statusCode(), 'eleven days after the switch, six after joining');

        self::mockTime('+2 days');
        $this->as($chidi, 'GET', $this->path());
        self::assertSame(ErrorCode::OrganisationTwoFactorOverdue->type(), $this->last()['type'] ?? null);
    }

    #[Test]
    public function aMemberWhoLeftAndIsInvitedBackHasSevenDaysFromReturning(): void
    {
        $chidi = $this->member('chidi@ire.events', 'Chidi Okoro', SeededRole::Member);
        $membership = $this->membershipOf($chidi);
        self::service(MembershipMachine::class)->move($membership, MembershipStatus::LeftOrRemoved, MembershipChannel::Settings, $chidi);
        self::em()->flush();
        $this->turnOnTwoFactor($this->owner);
        $this->set(['everyoneNeedsTwoFactor' => true]);

        self::mockTime('+30 days');
        $this->rejoin($chidi, MembershipStatus::Active, MembershipChannel::Invitation);

        self::mockTime('+6 days');
        $this->as($chidi, 'GET', $this->path());
        self::assertSame(200, $this->statusCode(), 'thirty-six days after the switch, six after returning');

        self::mockTime('+2 days');
        $this->as($chidi, 'GET', $this->path());
        self::assertSame(ErrorCode::OrganisationTwoFactorOverdue->type(), $this->last()['type'] ?? null);
    }

    #[Test]
    public function aMemberApprovedLateHasSevenDaysFromTheApproval(): void
    {
        $this->turnOnTwoFactor($this->owner);
        $this->set(['everyoneNeedsTwoFactor' => true]);
        $chidi = $this->account('chidi@ire.events', 'Chidi Okoro');
        $this->rejoin($chidi, MembershipStatus::PendingApproval, MembershipChannel::Request);

        self::mockTime('+10 days');
        $this->rejoin($chidi, MembershipStatus::Active, MembershipChannel::Request);

        self::mockTime('+6 days');
        $this->as($chidi, 'GET', $this->path());
        self::assertSame(200, $this->statusCode(), 'sixteen days after asking, six after approval');
        self::assertSame(0, self::service(TwoFactorHolds::class)->recordDue());

        self::mockTime('+2 days');
        self::assertSame(1, self::service(TwoFactorHolds::class)->recordDue());
    }

    #[Test]
    public function aLagosAndALondonMemberSeeTheSameInstantInTheirOwnZones(): void
    {
        $lagos = $this->member('bisi@ire.events', 'Bisi Adeyemi', SeededRole::Member);
        $london = $this->member('ada@ire.events', 'Ada Okoye', SeededRole::Member);
        $this->zone($lagos, 'Africa/Lagos');
        $this->zone($london, 'Europe/London');
        $this->turnOnTwoFactor($this->owner);
        $this->set(['everyoneNeedsTwoFactor' => true]);

        $inLagos = Type\shape(['at' => Type\string()], true)->coerce($this->standingOf($lagos)['twoFactorDue']);
        $inLondon = Type\shape(['at' => Type\string()], true)->coerce($this->standingOf($london)['twoFactorDue']);
        self::assertSame(new DateTimeImmutable($inLagos['at'])->getTimestamp(), new DateTimeImmutable($inLondon['at'])->getTimestamp());

        $mailer = self::service(UserMailer::class);
        $deadline = new DateTimeImmutable('2026-10-31 13:20:00 UTC');
        self::assertSame('Saturday 31 Oct at 14:20 GMT+1', $mailer->deadline($deadline, $this->fresh($lagos), 'en'));
        self::assertSame('Saturday 31 Oct at 13:20 GMT', $mailer->deadline($deadline, $this->fresh($london), 'en'));
    }

    #[Test]
    public function switchingOnAndOffIsAuditedAndSoIsEachMemberHeldBack(): void
    {
        $bisi = $this->member('bisi@ire.events', 'Bisi Adeyemi', SeededRole::Member);
        $this->turnOnTwoFactor($this->owner);
        $this->set(['everyoneNeedsTwoFactor' => true]);

        self::mockTime('+8 days');
        $holds = self::service(TwoFactorHolds::class);
        self::assertSame(1, $holds->recordDue());
        self::assertSame(0, $holds->recordDue(), 'each member once');
        $held = self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => TwoFactorHolds::HELD]);
        self::assertSame($bisi->getId()->toRfc4122(), $held?->getChanges()['user'][1] ?? null);

        $body = $this->set(['everyoneNeedsTwoFactor' => false]);
        self::assertSame(
            [[true, false], [false, true]],
            Vec\map(
                Vec\filter(Type\vec(Type\shape(['rule' => Type\string(), 'now' => Type\mixed(), 'was' => Type\mixed()], true))->coerce($body['changes']), static fn (array $change): bool => 'everyoneNeedsTwoFactor' === $change['rule']),
                static fn (array $change): array => [$change['was'], $change['now']],
            ),
        );
        $this->as($bisi, 'GET', $this->path());
        self::assertSame(200, $this->statusCode(), 'switching it off lets everyone back in');
    }

    #[Test]
    public function theAdministratorsRuleIsKeptWhileEveryoneNeedsTwoFactor(): void
    {
        $this->turnOnTwoFactor($this->owner);
        $this->set(['administratorsNeedTwoFactor' => true]);
        $this->set(['everyoneNeedsTwoFactor' => true]);
        $body = $this->set(['everyoneNeedsTwoFactor' => false]);

        self::assertTrue($body['administratorsNeedTwoFactor'] ?? null);
    }

    /** sc-9267: a picker switch asks before the account has saved the language, and the date follows the asking. */
    #[Test]
    public function theDeadlineIsWrittenInTheLanguageTheRequestAsksForOverTheStoredOne(): void
    {
        $bisi = $this->member('bisi@ire.events', 'Bisi Adeyemi', SeededRole::Member);
        $this->turnOnTwoFactor($this->owner);
        $this->set(['everyoneNeedsTwoFactor' => true]);
        $this->fresh($this->owner)->setLocale('en');
        $this->fresh($bisi)->setLocale('en');
        self::em()->flush();
        $written = Type\shape(['at' => Type\string(), 'written' => Type\string()], true);

        $rules = $written->coerce($this->as($this->owner, 'GET', $this->path(), language: 'es')['twoFactorDeadline']);
        $due = $written->coerce($this->standingOf($bisi, 'fr')['twoFactorDue']);

        $mailer = self::service(UserMailer::class);
        self::assertSame($mailer->deadline(new DateTimeImmutable($rules['at']), $this->fresh($this->owner), 'es'), $rules['written']);
        self::assertSame($mailer->deadline(new DateTimeImmutable($due['at']), $this->fresh($bisi), 'fr'), $due['written']);
    }

    /** sc-9267: a request that names none of the four reads the account's saved language, not the default. */
    #[Test]
    #[DataProvider('namingNoneOfTheFour')]
    public function theDeadlineIsWrittenInTheSavedLanguageWhenTheRequestNamesNone(string $language): void
    {
        $this->turnOnTwoFactor($this->owner);
        $this->set(['everyoneNeedsTwoFactor' => true]);
        $this->fresh($this->owner)->setLocale('pt');
        self::em()->flush();

        $deadline = Type\shape(['at' => Type\string(), 'written' => Type\string()], true)->coerce($this->as($this->owner, 'GET', $this->path(), language: $language)['twoFactorDeadline']);

        $written = fn (string $locale): string => self::service(UserMailer::class)->deadline(new DateTimeImmutable($deadline['at']), $this->fresh($this->owner), $locale);
        self::assertSame($written('pt'), $deadline['written']);
        self::assertNotSame($written('en'), $deadline['written']);
    }

    /**
     * An empty header, because the test client otherwise sends `en-us` for us.
     *
     * @return iterable<string, array{string}>
     */
    public static function namingNoneOfTheFour(): iterable
    {
        yield 'no header' => [''];
        yield 'only German' => ['de'];
    }

    /** Regression: an organisation without the rule never holds anybody back. */
    #[Test]
    public function anOrganisationWithoutTheRuleHoldsNobodyBack(): void
    {
        $bisi = $this->member('bisi@ire.events', 'Bisi Adeyemi', SeededRole::Member);

        self::mockTime('+30 days');

        $this->as($bisi, 'GET', $this->path());
        self::assertSame(200, $this->statusCode());
        self::assertNull($this->standingOf($bisi)['twoFactorDue']);
    }

    #[Test]
    public function requiredSignOnLeavesAMemberAtTheDomainOutOfTheCountAndEmailWhileAnOwnerAtItStaysIn(): void
    {
        $this->member('bisi@ire.events', 'Bisi Adeyemi', SeededRole::Admin);
        $kemi = $this->member('kemi@ire.events', 'Kemi Ojo', SeededRole::Owner);
        $this->member('tope@gmail.com', 'Tope Bello', SeededRole::Member);
        $this->turnOnTwoFactor($this->owner);
        $this->requireSignOn();

        $body = $this->set(['everyoneNeedsTwoFactor' => true]);

        self::assertSame(200, $this->statusCode(), Json\encode($body));
        self::assertSame(['Kemi Ojo', 'Tope Bello'], $this->named($body));
        self::assertSame(2, Type\shape(['count' => Type\int()], true)->coerce($body['withoutTwoFactor'] ?? null)['count']);
        self::assertSame(['kemi@ire.events', 'tope@gmail.com'], Vec\sort(Vec\map($this->mails(), static fn (Email $mail): string => $mail->getTo()[0]->getAddress())));
        self::assertNotNull($this->standingOf($kemi)['twoFactorDue'], 'an Owner keeps their own sign-in, so is still held to it');
    }

    #[Test]
    public function aMemberRequiredSignOnLeavesOutSeesNoBannerAndIsNeverHeldBack(): void
    {
        $bisi = $this->member('bisi@ire.events', 'Bisi Adeyemi', SeededRole::Member);
        $tope = $this->member('tope@gmail.com', 'Tope Bello', SeededRole::Member);
        $this->turnOnTwoFactor($this->owner);
        $this->requireSignOn();
        $this->set(['everyoneNeedsTwoFactor' => true]);

        self::assertNull($this->standingOf($bisi)['twoFactorDue']);

        self::mockTime('+8 days');
        self::assertSame(1, self::service(TwoFactorHolds::class)->recordDue(), 'only the member at another address is recorded as held');
        $this->as($bisi, 'GET', $this->path());
        self::assertSame(200, $this->statusCode());
        $this->as($tope, 'GET', $this->path());
        self::assertSame(403, $this->statusCode(), 'a member at any other address is held as before');
    }

    #[Test]
    public function singleSignOnThatIsOnButNotRequiredLeavesNobodyOut(): void
    {
        $bisi = $this->member('bisi@ire.events', 'Bisi Adeyemi', SeededRole::Member);
        $this->turnOnTwoFactor($this->owner);
        $this->proveDomain();

        $body = $this->set(['everyoneNeedsTwoFactor' => true]);

        self::assertSame(['Bisi Adeyemi'], $this->named($body));
        self::assertSame(['bisi@ire.events'], Vec\map($this->mails(), static fn (Email $mail): string => $mail->getTo()[0]->getAddress()));
        self::assertNotNull($this->standingOf($bisi)['twoFactorDue']);
    }

    #[Test]
    public function switchingRequiredSignOnOffPutsTheMemberBackInTheCountWithNoEmail(): void
    {
        $bisi = $this->member('bisi@ire.events', 'Bisi Adeyemi', SeededRole::Member);
        $this->turnOnTwoFactor($this->owner);
        $this->requireSignOn();
        $this->set(['everyoneNeedsTwoFactor' => true]);
        self::assertSame([], $this->mails(), 'left out while required sign-on is on');

        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $organisation->setSsoRequiredSince(null);
        self::em()->flush();

        self::assertSame(['Bisi Adeyemi'], $this->named($this->as($this->owner, 'GET', $this->path())));
        self::assertSame([], $this->mails());
        self::assertNotNull($this->standingOf($bisi)['twoFactorDue']);
    }

    #[Test]
    public function aNoticeQueuedBeforeItNamedItsOrganisationIsStillDelivered(): void
    {
        $member = $this->account('queued@ire.events', 'Queued Member');
        $payload = ['email' => SignInRulesNotice::DUE, 'organisation' => 'Ìrè Events', 'by' => ['id' => $member->getId()->toRfc4122(), 'name' => 'Queued Member'], 'changes' => [], 'at' => '2026-11-29T09:00:00+00:00', 'asked' => null];

        self::assertTrue(self::service(SignInRulesNotice::class)->isStillDue($payload, $member->getId()));
    }

    /**
     * @param array<string, mixed> $rules
     *
     * @return array<string, mixed>
     */
    private function set(array $rules): array
    {
        return $this->as($this->owner, 'PATCH', $this->path(), $rules);
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return list<string>
     */
    private function named(array $body): array
    {
        return Vec\map(
            Type\shape(['named' => Type\vec(Type\shape(['name' => Type\string()], true))], true)->coerce($body['withoutTwoFactor'] ?? null)['named'],
            static fn (array $member): string => $member['name'],
        );
    }

    private function proveDomain(): void
    {
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $domain = new EmailDomain($organisation, 'ire.events', 'proof', new Clock()->now());
        $domain->found(new Clock()->now());
        self::em()->persist($domain);
        self::em()->flush();
    }

    private function requireSignOn(): void
    {
        $this->proveDomain();
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $organisation->setSsoRequiredSince(new Clock()->now());
        self::em()->flush();
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address, string $name, SeededRole $seeded): User
    {
        $user = $this->account($address, $name);
        $this->join($user, $this->organisation, $seeded);

        return $user;
    }

    private function join(User $user, Organisation $organisation, SeededRole $seeded): void
    {
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $organisation->getId(), 'seededAs' => $seeded]);
        $managed = self::em()->find(Organisation::class, $organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($managed, $this->fresh($user), Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new Clock()->now()));
        self::em()->flush();
    }

    private function rejoin(User $user, MembershipStatus $entry, MembershipChannel $channel): void
    {
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation->getId(), 'seededAs' => SeededRole::Member]);
        $managed = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::service(MembershipMachine::class)->join($managed, $this->fresh($user), Type\instance_of(Role::class)->coerce($role), $entry, $channel, $this->fresh($user));
        self::em()->flush();
    }

    private function membershipOf(User $user): Membership
    {
        return self::em()->getRepository(Membership::class)->findOneBy(['user' => $user->getId()]) ?? self::fail('no membership');
    }

    private function zone(User $user, string $zone): void
    {
        $this->fresh($user)->setTimezone($zone);
        self::em()->flush();
    }

    private function turnOnTwoFactor(User $user): void
    {
        $factor = new TwoFactorFactor($this->fresh($user), self::service(SecretBox::class)->seal(self::SECRET));
        $factor->activate(new Clock()->now());
        self::em()->persist($factor);
        self::em()->flush();
    }

    private function fresh(User $user): User
    {
        return self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
    }

    private function standingOf(User $user, ?string $language = null): array
    {
        $organisations = Type\vec(Type\shape(['id' => Type\string(), 'twoFactorDue' => Type\mixed()], true))->coerce($this->as($user, 'GET', '/api/orgs', language: $language)['organisations']);
        $mine = Iter\first(Vec\filter($organisations, fn (array $organisation): bool => $organisation['id'] === $this->organisation->getId()->toRfc4122())) ?? self::fail('not a member');

        return ['twoFactorDue' => $mine['twoFactorDue']];
    }

    /** @return list<Email> */
    private function mails(): array
    {
        $subject = self::service(TranslatorInterface::class)->trans('signInRules.twoFactorDue.subject', ['{organisation}' => 'Ìrè Events', '{deadline}' => "\0"], 'emails', 'en');
        $due = '/^' . Str\join(Vec\map(Str\split($subject, "\0"), static fn (string $part): string => \preg_quote($part, '/')), '.+') . '$/u';

        return Vec\map(Vec\filter(
            self::getMailerMessages(),
            static fn (object $message): bool => $message instanceof Email && Regex\matches((string) $message->getSubject(), $due),
        ), static fn (object $message): Email => Type\instance_of(Email::class)->coerce($message));
    }

    private function path(): string
    {
        return '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/sign-in-rules';
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(User $user, string $method, string $path, ?array $body = null, ?string $language = null): array
    {
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($this->fresh($user)),
            ...(null === $language ? [] : ['HTTP_ACCEPT_LANGUAGE' => $language]),
        ], content: null === $body ? null : Json\encode([] === $body ? new stdClass() : $body));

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
