<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Credits\CreditLedger;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\Mail\UserMailer;
use App\Domain\User\UserRegistrar;
use App\Entity\BillingAccount;
use App\Entity\Organisation;
use App\Entity\SupportGrant;
use App\Entity\User;
use App\Enum\CreditLedgerKind;
use App\Enum\SupportPermission;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Mime\Email;
use Symfony\Component\Uid\Uuid;

/** sc-147455: support grants credits or credits back a WhatsApp or SMS use line, and a correction above the catalogue's 10,000 waits for a second agent with the billing permission. */
final class SupportCreditsTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $ana;
    private User $ada;
    private Organisation $organisation;
    private Uuid $account;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-12-11T10:00:00Z'));
        $owner = $this->account('owner@ire.events', 'Funmi Adeyemi');
        self::onboard($owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->account = $this->accountOf($this->organisation);
        $this->ana = $this->staff('ana@soirely.test', 'Ana Lima');
        $this->ada = $this->staff('ada@soirely.test', 'Ada Okafor');
        self::service(CreditLedger::class)->write($this->account, $this->organisation->getId(), CreditLedgerKind::Granted, 96, 'opening/test', new DateTimeImmutable('2026-12-01T08:00:00Z'));
    }

    #[Test]
    public function aGrantAddsOneLineTheCustomerReadsAsAddedBySupportAndRaisesTheBalance(): void
    {
        $this->signIn($this->ana);

        self::assertSame(['applied', 596], $this->outcome($this->post('/grants', ['credits' => '500', 'reason' => 'Goodwill for the 3 Dec delay, ticket 4244'])));
        self::assertSame(596, $this->credits()['balance']);
        self::assertSame([['granted', 500]], $this->ledger("reference LIKE 'support/%'"));

        $audit = $this->audit('organisation.credits_granted');
        self::assertSame(['agent', 'Ana Lima'], [$audit['actor_type'], $audit['actor_label']]);
        self::assertSame(['credits' => [null, 500], 'balance' => [96, 596], 'reason' => [null, 'Goodwill for the 3 Dec delay, ticket 4244'], 'askedBy' => [null, 'Ana Lima']], $audit['changes']);
    }

    #[Test]
    public function aCreditBackOnAWhatsAppLineAddsAReturnNamingItsLine(): void
    {
        $this->used('whatsapp', 312, 624, '2026-12-09T17:02:00Z');
        $this->signIn($this->ana);

        $line = $this->lineOf($this->credits(), 'used:whatsapp:2026-12-09');
        self::assertSame(['used' => 624, 'returned' => 0, 'left' => 624], $line['creditBack']);

        self::assertSame(['applied', 196], $this->outcome($this->post('/credit-backs', ['line' => 'used:whatsapp:2026-12-09', 'credits' => '100', 'reason' => '200 failed with 131026, ticket 4260'])));

        $credits = $this->credits();
        self::assertSame(['used' => 624, 'returned' => 100, 'left' => 524], $this->lineOf($credits, 'used:whatsapp:2026-12-09')['creditBack']);
        $returned = Iter\first(Vec\filter($this->lines($credits), static fn (array $one): bool => 'refunded' === $one['kind']));
        self::assertNotNull($returned);
        self::assertSame([100, ['channel' => 'whatsapp', 'date' => '2026-12-09', 'units' => 312], null], [$returned['credits'], $returned['corrects'], $returned['creditBack']]);
    }

    #[Test]
    public function noCreditBackOnAnAssistantLineOrAnyOtherKind(): void
    {
        $this->used('ai_request', 6, 12, '2026-12-09T10:00:00Z');
        $this->signIn($this->ana);

        self::assertNull($this->lineOf($this->credits(), 'used:ai_request:2026-12-09')['creditBack']);
        $this->post('/credit-backs', ['line' => 'used:ai_request:2026-12-09', 'credits' => '1', 'reason' => 'A draft']);
        self::assertResponseStatusCodeSame(404);
        $this->post('/credit-backs', ['line' => 'used:sms:2026-12-09', 'credits' => '1', 'reason' => 'Nothing sent that day']);
        self::assertResponseStatusCodeSame(404);
    }

    #[Test]
    public function eachRefusalIsUnderItsFieldAndNothingIsSaved(): void
    {
        $this->used('whatsapp', 312, 624, '2026-12-09T17:02:00Z');
        $this->signIn($this->ana);
        $this->post('/credit-backs', ['line' => 'used:whatsapp:2026-12-09', 'credits' => '100', 'reason' => 'Earlier']);

        foreach ([
            [['credits' => '', 'reason' => 'x'], 'credits', 'Enter the amount.'],
            [['credits' => '0', 'reason' => 'x'], 'credits', 'Enter a whole number from 1.'],
            [['credits' => '-5', 'reason' => 'x'], 'credits', 'Enter a whole number from 1.'],
            [['credits' => '2.5', 'reason' => 'x'], 'credits', 'Enter a whole number from 1.'],
            [['credits' => '4.000', 'reason' => 'x'], 'credits', 'Enter a whole number from 1.'],
            [['credits' => '1,00', 'reason' => 'x'], 'credits', 'Enter a whole number from 1.'],
            [['credits' => '525', 'reason' => 'x'], 'credits', 'Enter 524 or less: that is what is left on this line.'],
            [['credits' => '10', 'reason' => '  '], 'reason', 'Enter the reason.'],
        ] as [$sent, $field, $words]) {
            $this->post('/credit-backs', ['line' => 'used:whatsapp:2026-12-09', ...$sent]);
            self::assertResponseStatusCodeSame(422);
            $violations = Type\vec(Type\shape(['propertyPath' => Type\string(), 'message' => Type\string()], true))->coerce($this->body()['violations']);
            self::assertSame([$field, $words], [$violations[0]['propertyPath'], $violations[0]['message']], $sent['credits']);
        }

        self::assertSame(196, $this->credits()['balance']);
        self::assertSame(1, $this->rows('SELECT COUNT(*) FROM credit_corrections'));
    }

    #[Test]
    public function creditBacksFromTwoOrganisationsOnOneAccountCountAgainstEachOther(): void
    {
        $other = $this->secondOrganisationOnTheAccount();
        $this->used('whatsapp', 100, 200, '2026-12-09T12:00:00Z');
        $this->signIn($this->ana);

        $this->post('/credit-backs', ['line' => 'used:whatsapp:2026-12-09', 'credits' => '150', 'reason' => 'From Ìrè Events']);
        self::assertResponseIsSuccessful();

        $theirs = '/api/support/organisations/' . $other->getId()->toRfc4122() . '/billing/credits';
        self::assertSame(['used' => 200, 'returned' => 150, 'left' => 50], $this->lineOf($this->read($theirs), 'used:whatsapp:2026-12-09')['creditBack']);
        $this->client->request('POST', $theirs . '/credit-backs', content: Json\encode(['line' => 'used:whatsapp:2026-12-09', 'credits' => '51', 'reason' => 'From the other page']));
        self::assertResponseStatusCodeSame(422);
        self::assertStringContainsString('Enter 50 or less', (string) $this->client->getResponse()->getContent());
        $this->post('/credit-backs', ['line' => 'used:whatsapp:2026-12-09', 'credits' => '50', 'reason' => 'The rest']);
        $this->post('/credit-backs', ['line' => 'used:whatsapp:2026-12-09', 'credits' => '1', 'reason' => 'Nothing left']);
        self::assertResponseStatusCodeSame(422);
        self::assertStringContainsString('No credits are left on this line.', (string) $this->client->getResponse()->getContent());

        $this->used('whatsapp', 10_000, 20_000, '2026-12-08T12:00:00Z');
        $id = Type\string()->coerce($this->post('/credit-backs', ['line' => 'used:whatsapp:2026-12-08', 'credits' => '12000', 'reason' => 'A broadcast failed'])['id']);
        $this->signIn($this->ada);
        $this->client->request('POST', $theirs . '/corrections/' . $id . '/approve', content: Json\encode([]));
        self::assertResponseIsSuccessful();
        self::assertSame(
            [$this->organisation->getId()->toRfc4122()],
            Vec\map(self::em()->getConnection()->fetchFirstColumn("SELECT organisation_id FROM audit_entries WHERE action = 'organisation.credits_credit_back_approved'"), static fn (mixed $organisation): string => Type\string()->coerce($organisation)),
            'audited where it was asked, not on the page it was approved from',
        );
    }

    #[Test]
    public function aDecisionAfterTheAskingOrganisationPaysSeparatelyIsAuditedOnThePageItWasMadeFrom(): void
    {
        $other = $this->secondOrganisationOnTheAccount();
        $this->signIn($this->ana);
        $id = Type\string()->coerce($this->post('/grants', ['credits' => '15000', 'reason' => 'Goodwill after the outage'])['id']);

        $separate = new BillingAccount('owner@ire.events', 'NGN', 'NG');
        self::em()->persist($separate);
        self::em()->flush();
        self::em()->getConnection()->executeStatement('UPDATE subscriptions SET billing_account_id = ? WHERE organisation_id = ?', [$separate->getId()->toRfc4122(), $this->organisation->getId()->toRfc4122()]);
        self::em()->clear();

        $this->signIn($this->ada);
        $this->client->request('POST', '/api/support/organisations/' . $other->getId()->toRfc4122() . '/billing/credits/corrections/' . $id . '/approve', content: Json\encode([]));
        self::assertResponseIsSuccessful();
        self::assertSame(
            [$other->getId()->toRfc4122()],
            Vec\map(self::em()->getConnection()->fetchFirstColumn("SELECT organisation_id FROM audit_entries WHERE action = 'organisation.credits_grant_approved'"), static fn (mixed $organisation): string => Type\string()->coerce($organisation)),
            'not in the Audit log of an organisation that no longer pays from the account',
        );
    }

    #[Test]
    public function aGroupedAmountIsReadInTheConsolesLanguageAndWaitsAboveTenThousandAsThePlainOneDoes(): void
    {
        $this->signIn($this->ana);
        $this->post('/grants', ['credits' => '10,000', 'reason' => 'Exactly the line']);
        self::assertSame(['applied', 10_096], $this->outcome($this->body()));
        self::assertSame(['awaiting', 10_096], $this->outcome($this->post('/grants', ['credits' => '12,000', 'reason' => 'Goodwill'])));

        $this->client->setServerParameter('HTTP_ACCEPT_LANGUAGE', 'es');
        self::assertSame(['awaiting', 10_096], $this->outcome($this->post('/grants', ['credits' => '12.000', 'reason' => 'Goodwill'])));
        $this->post('/grants', ['credits' => '4,5', 'reason' => 'x']);
        self::assertResponseStatusCodeSame(422);
    }

    #[Test]
    public function aGrantAboveTenThousandWaitsAndAppliesOnlyOnASecondAgentsApproval(): void
    {
        $this->signIn($this->ana);
        $this->post('/grants', ['credits' => '10000', 'reason' => 'Exactly the line']);
        self::assertSame(['applied', 10_096], $this->outcome($this->body()), 'exactly 10,000 applies at once');

        $asked = $this->post('/grants', ['credits' => '15000', 'reason' => 'Goodwill after the outage, ticket 4248']);
        self::assertSame(['awaiting', 10_096], $this->outcome($asked));
        $id = Type\string()->coerce($asked['id']);

        $credits = $this->credits();
        self::assertSame(10_096, $credits['balance']);
        self::assertSame(10_000, $credits['approvalAbove']);
        $waiting = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($credits['awaiting']);
        self::assertSame([$id, 'grant', 15_000, null, 'Ana Lima', 'Goodwill after the outage, ticket 4248', true], [$waiting[0]['id'], $waiting[0]['kind'], $waiting[0]['credits'], $waiting[0]['line'], $waiting[0]['askedBy'], $waiting[0]['reason'], $waiting[0]['mine']]);
        self::assertSame(['ada@soirely.test'], $this->emailedAbout('creditApproval.grant.subject'), 'every other billing agent, not the asker');

        $this->signIn($this->ada);
        self::assertFalse(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->credits()['awaiting'])[0]['mine']);
        self::assertSame(['applied', 25_096], $this->outcome($this->post('/corrections/' . $id . '/approve', [])));
        self::assertSame([], $this->credits()['awaiting']);

        $audit = $this->audit('organisation.credits_grant_approved');
        self::assertSame(['credits' => [null, 15_000], 'balance' => [10_096, 25_096], 'reason' => [null, 'Goodwill after the outage, ticket 4248'], 'decidedBy' => [null, 'Ada Okafor'], 'askedBy' => [null, 'Ana Lima']], $audit['changes']);
        self::assertSame(['credits' => [null, 15_000], 'balance' => [10_096, 10_096], 'reason' => [null, 'Goodwill after the outage, ticket 4248'], 'askedBy' => [null, 'Ana Lima']], $this->audit('organisation.credits_grant_asked')['changes']);

        $this->post('/corrections/' . $id . '/approve', []);
        self::assertResponseStatusCodeSame(409, 'decided once');
    }

    #[Test]
    public function theAskersOwnApprovalIsRefusedAndOnlyTheyCanWithdraw(): void
    {
        $this->signIn($this->ana);
        $id = Type\string()->coerce($this->post('/grants', ['credits' => '12000', 'reason' => 'Promised with the renewal'])['id']);

        foreach (['approve', 'decline'] as $how) {
            $this->post('/corrections/' . $id . '/' . $how, ['reason' => 'Mine']);
            self::assertResponseStatusCodeSame(403, $how);
        }

        $this->signIn($this->ada);
        $this->post('/corrections/' . $id . '/withdraw', []);
        self::assertResponseStatusCodeSame(403, 'only its asker withdraws it');

        $this->signIn($this->ana);
        self::assertSame(['withdrawn', 96], $this->outcome($this->post('/corrections/' . $id . '/withdraw', [])));
        $changes = $this->audit('organisation.credits_grant_withdrawn')['changes'];
        self::assertSame([[96, 96], [null, 'Promised with the renewal']], [$changes['balance'], $changes['reason']]);
    }

    #[Test]
    public function aDeclineNeedsAReasonAndChangesNothing(): void
    {
        $this->signIn($this->ana);
        $id = Type\string()->coerce($this->post('/grants', ['credits' => '15000', 'reason' => 'Goodwill'])['id']);
        $this->signIn($this->ada);

        $this->post('/corrections/' . $id . '/decline', ['reason' => ' ']);
        self::assertResponseStatusCodeSame(422);
        self::assertSame(['declined', 96], $this->outcome($this->post('/corrections/' . $id . '/decline', ['reason' => 'Too much for one outage'])));

        $changes = $this->audit('organisation.credits_grant_declined')['changes'];
        self::assertSame([[null, 'Goodwill'], [null, 'Too much for one outage'], [96, 96]], [$changes['reason'], $changes['declinedBecause'], $changes['balance']]);
    }

    #[Test]
    public function anApprovalIsRefusedWhenAnEarlierCreditBackLeftTooLittleAndTheRequestStillWaits(): void
    {
        $this->used('whatsapp', 10_000, 20_000, '2026-12-09T17:02:00Z');
        $this->signIn($this->ada);
        $id = Type\string()->coerce($this->post('/credit-backs', ['line' => 'used:whatsapp:2026-12-09', 'credits' => '15000', 'reason' => 'A broadcast failed'])['id']);
        self::assertSame(['used' => 20_000, 'returned' => 0, 'left' => 20_000], $this->lineOf($this->credits(), 'used:whatsapp:2026-12-09')['creditBack'], 'a credit back waiting returns nothing');
        $this->signIn($this->ana);
        $this->post('/credit-backs', ['line' => 'used:whatsapp:2026-12-09', 'credits' => '5000', 'reason' => 'Earlier']);
        $this->post('/credit-backs', ['line' => 'used:whatsapp:2026-12-09', 'credits' => '4000', 'reason' => 'Since']);

        $this->post('/corrections/' . $id . '/approve', []);
        self::assertResponseStatusCodeSame(409);
        self::assertSame([11_000, 'Only 11,000 credits are left on this line.'], [$this->body()['left'], $this->body()['detail']]);
        self::assertSame(9096, $this->credits()['balance']);
        self::assertCount(1, Type\vec(Type\mixed())->coerce($this->credits()['awaiting']));
        self::assertSame(0, $this->rows("SELECT COUNT(*) FROM audit_entries WHERE action = 'organisation.credits_credit_back_approved'"), 'a refused approval writes no line');
    }

    #[Test]
    public function aCreditBackOnLondonsLineCountsAgainstTheSendsLagossLineShares(): void
    {
        $lagos = $this->londonAndLagos();
        $this->signIn($this->ana);

        $this->post('/credit-backs', ['line' => 'used:whatsapp:2026-12-06', 'credits' => '20', 'reason' => 'Failed at 23:30']);
        self::assertResponseIsSuccessful();

        self::assertSame(['used' => 60, 'returned' => 20, 'left' => 40], $this->lineOf($this->read($this->pathOf($lagos)), 'used:whatsapp:2026-12-07')['creditBack']);
        self::assertSame(['used' => 40, 'returned' => 0, 'left' => 40], $this->lineOf($this->credits(), 'used:whatsapp:2026-12-07')['creditBack']);
        $this->client->request('POST', $this->pathOf($lagos) . '/credit-backs', content: Json\encode(['line' => 'used:whatsapp:2026-12-07', 'credits' => '41', 'reason' => 'Again from Lagos']));
        self::assertResponseStatusCodeSame(422);
        self::assertStringContainsString('Enter 40 or less', (string) $this->client->getResponse()->getContent());
    }

    #[Test]
    public function aCreditBackCountsAgainstAnotherLineOnlyUpToTheSendsTheyShare(): void
    {
        $lagos = $this->londonAndLagos();
        $this->signIn($this->ana);

        $this->post('/credit-backs', ['line' => 'used:whatsapp:2026-12-06', 'credits' => '5', 'reason' => 'A few']);
        self::assertSame(55, $this->leftOn($lagos, 'used:whatsapp:2026-12-07'));
        $this->post('/credit-backs', ['line' => 'used:whatsapp:2026-12-06', 'credits' => '45', 'reason' => 'The rest of the day']);
        self::assertSame(40, $this->leftOn($lagos, 'used:whatsapp:2026-12-07'), 'not 10: only the 20 sent at 23:30 fall on both lines');
        self::assertSame(0, $this->leftOn($this->organisation, 'used:whatsapp:2026-12-06'));
    }

    #[Test]
    public function aCreditBackOnLagossLineCountsAgainstBothOfLondonsLines(): void
    {
        $lagos = $this->londonAndLagos();
        $this->signIn($this->ana);

        $this->client->request('POST', $this->pathOf($lagos) . '/credit-backs', content: Json\encode(['line' => 'used:whatsapp:2026-12-07', 'credits' => '60', 'reason' => 'All of Lagos\'s 7 Dec']));
        self::assertResponseIsSuccessful();

        self::assertSame(30, $this->leftOn($this->organisation, 'used:whatsapp:2026-12-06'));
        self::assertSame(0, $this->leftOn($this->organisation, 'used:whatsapp:2026-12-07'));
        $this->post('/credit-backs', ['line' => 'used:whatsapp:2026-12-07', 'credits' => '1', 'reason' => 'Nothing left']);
        self::assertResponseStatusCodeSame(422);
        self::assertStringContainsString('No credits are left on this line.', (string) $this->client->getResponse()->getContent());
    }

    #[Test]
    public function overlappingCreditBacksCannotShowMoreReturnedThanTheLineUsed(): void
    {
        $lagos = $this->londonAndLagos();
        $this->signIn($this->ana);

        $this->client->request('POST', $this->pathOf($lagos) . '/credit-backs', content: Json\encode(['line' => 'used:whatsapp:2026-12-07', 'credits' => '60', 'reason' => 'All of Lagos\'s 7 Dec']));
        self::assertResponseIsSuccessful();
        $this->post('/credit-backs', ['line' => 'used:whatsapp:2026-12-06', 'credits' => '30', 'reason' => 'The rest of London\'s 6 Dec']);
        self::assertResponseIsSuccessful();

        self::assertSame(['used' => 60, 'returned' => 60, 'left' => 0], $this->lineOf($this->read($this->pathOf($lagos)), 'used:whatsapp:2026-12-07')['creditBack']);
        self::assertSame(['used' => 50, 'returned' => 50, 'left' => 0], $this->lineOf($this->credits(), 'used:whatsapp:2026-12-06')['creditBack']);
    }

    #[Test]
    public function twoCreditBacksOnTheSameDayInTheSameTimeZoneCountOnBothOrganisationsLines(): void
    {
        $lagos = $this->secondOrganisationOnTheAccount();
        $this->used('whatsapp', 25, 50, '2026-12-06T10:00:00Z');
        $this->signIn($this->ana);
        $line = 'used:whatsapp:2026-12-06';

        $this->post('/credit-backs', ['line' => $line, 'credits' => '20', 'reason' => 'From Ìrè Events']);
        self::assertResponseIsSuccessful();
        $this->client->request('POST', $this->pathOf($lagos) . '/credit-backs', content: Json\encode(['line' => $line, 'credits' => '10', 'reason' => 'From Ìrè Lagos']));
        self::assertResponseIsSuccessful();

        $expected = ['used' => 50, 'returned' => 30, 'left' => 20];
        self::assertSame($expected, $this->lineOf($this->credits(), $line)['creditBack']);
        self::assertSame($expected, $this->lineOf($this->read($this->pathOf($lagos)), $line)['creditBack']);
    }

    #[Test]
    public function anApprovalIsRefusedWhenACreditBackOnAnotherOrganisationsLineTookTheSharedSends(): void
    {
        $lagos = $this->londonAndLagos(large: true);
        $this->signIn($this->ada);
        $this->client->request('POST', $this->pathOf($lagos) . '/credit-backs', content: Json\encode(['line' => 'used:whatsapp:2026-12-07', 'credits' => '15000', 'reason' => 'A broadcast failed']));
        $id = Type\string()->coerce($this->body()['id']);
        $this->signIn($this->ana);
        $this->post('/credit-backs', ['line' => 'used:whatsapp:2026-12-06', 'credits' => '10000', 'reason' => 'From London']);
        self::assertResponseIsSuccessful();

        $this->client->request('POST', $this->pathOf($lagos) . '/corrections/' . $id . '/approve', content: Json\encode([]));
        self::assertResponseStatusCodeSame(409);
        self::assertSame([10_000, 'Only 10,000 credits are left on this line.'], [$this->body()['left'], $this->body()['detail']]);
    }

    #[Test]
    public function aCreditBackKeepsItsSendsWhenItsOrganisationsTimeZoneChanges(): void
    {
        $lagos = $this->londonAndLagos();
        $this->signIn($this->ana);
        $this->post('/credit-backs', ['line' => 'used:whatsapp:2026-12-06', 'credits' => '50', 'reason' => 'All of London\'s 6 Dec']);

        self::em()->getConnection()->executeStatement("UPDATE organisations SET timezone = 'Africa/Lagos' WHERE id = ?", [$this->organisation->getId()->toRfc4122()]);
        self::em()->clear();

        self::assertSame(40, $this->leftOn($lagos, 'used:whatsapp:2026-12-07'));
        self::assertSame(['used' => 60, 'returned' => 20, 'left' => 40], $this->lineOf($this->credits(), 'used:whatsapp:2026-12-07')['creditBack'], 'its own 7 Dec in Lagos still shares the 23:30 sends');
        self::assertSame(['used' => 30, 'returned' => 30, 'left' => 0], $this->lineOf($this->credits(), 'used:whatsapp:2026-12-06')['creditBack'], 'its own 6 Dec in Lagos holds only the 10:00 sends');
    }

    #[Test]
    public function onTheDayCairosClocksGoForwardAtMidnightTheLineEndsWhereTheNextDayBegins(): void
    {
        self::em()->getConnection()->executeStatement("UPDATE organisations SET timezone = 'Africa/Cairo' WHERE id = ?", [$this->organisation->getId()->toRfc4122()]);
        self::em()->clear();
        $this->used('whatsapp', 5, 10, '2026-04-24T12:00:00Z');
        $this->used('whatsapp', 10, 20, '2026-04-24T21:30:00Z');
        $this->signIn($this->ana);

        self::assertSame(['used' => 10, 'returned' => 0, 'left' => 10], $this->lineOf($this->credits(), 'used:whatsapp:2026-04-24')['creditBack'], '25 Apr in Cairo begins at 21:00 UTC');
        $this->post('/credit-backs', ['line' => 'used:whatsapp:2026-04-24', 'credits' => '11', 'reason' => 'More than the day took']);
        self::assertResponseStatusCodeSame(422);
        $this->post('/credit-backs', ['line' => 'used:whatsapp:2026-04-24', 'credits' => '10', 'reason' => 'All of 24 Apr']);
        self::assertResponseIsSuccessful();
        self::assertSame(['used' => 20, 'returned' => 0, 'left' => 20], $this->lineOf($this->credits(), 'used:whatsapp:2026-04-25')['creditBack'], 'the 24 Apr credit back counts nothing against 25 Apr');
    }

    #[Test]
    public function aGrantFromNothingReleasesHeldMessages(): void
    {
        self::service(CreditLedger::class)->write($this->account, $this->organisation->getId(), CreditLedgerKind::Used, -96, 'used/test', new DateTimeImmutable('2026-12-10T08:00:00Z'));
        $held = $this->heldDelivery('2026-12-10 09:00:00');
        $this->signIn($this->ana);

        $this->post('/grants', ['credits' => '50', 'reason' => 'Goodwill']);

        self::assertSame('2026-12-10 09:00:00', self::em()->getConnection()->fetchOne('SELECT next_attempt_at FROM notification_deliveries WHERE id = ?', [$held]));
    }

    #[Test]
    public function aGrantIsRefusedWithoutThePermission(): void
    {
        $kemi = $this->account('kemi@soirely.test', 'Kemi Bello');
        self::onboard($kemi, withOrganisation: false);

        foreach ([$this->ownerOf(), $kemi] as $who) {
            $this->signIn($who);
            $this->post('/grants', ['credits' => '500', 'reason' => 'Goodwill']);
            self::assertResponseStatusCodeSame(404);
            self::assertArrayNotHasKey('organisation', $this->body());
        }

        self::assertSame(0, $this->rows('SELECT COUNT(*) FROM credit_corrections'));
    }

    /** @return array<string, mixed> */
    private function post(string $path, array $body): array
    {
        $this->client->request('POST', $this->path() . $path, content: Json\encode($body));

        return $this->body();
    }

    /** @return array{0: mixed, 1: mixed} */
    private function outcome(array $answer): array
    {
        return [$answer['status'] ?? null, $answer['balance'] ?? null];
    }

    /** @return array<string, mixed> */
    private function credits(): array
    {
        return $this->read($this->path());
    }

    /** @return array<string, mixed> */
    private function read(string $path): array
    {
        $this->client->request('GET', $path);
        self::assertResponseIsSuccessful();

        return $this->body();
    }

    /** @return list<array<string, mixed>> */
    private function lines(array $credits): array
    {
        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($credits['lines']);
    }

    /** @return array<string, mixed> */
    private function lineOf(array $credits, string $key): array
    {
        return Iter\first(Vec\filter($this->lines($credits), static fn (array $line): bool => $key === $line['key'])) ?? self::fail('no line ' . $key);
    }

    /** @return list<array{0: string, 1: int}> */
    private function ledger(string $where): array
    {
        return Vec\map(
            Type\vec(Type\shape(['kind' => Type\string(), 'credits' => Type\int()]))->coerce(self::em()->getConnection()->fetchAllAssociative('SELECT kind, credits FROM credit_ledger_entries WHERE ' . $where . ' ORDER BY occurred_at')),
            static fn (array $row): array => [$row['kind'], $row['credits']],
        );
    }

    /** @return array{actor_type: string, actor_label: ?string, changes: array<string, mixed>} */
    private function audit(string $action): array
    {
        $row = Type\shape(['actor_type' => Type\string(), 'actor_label' => Type\nullable(Type\string()), 'changes' => Type\string()])->coerce(self::em()->getConnection()->fetchAssociative('SELECT actor_type, actor_label, changes::text AS changes FROM audit_entries WHERE action = ? ORDER BY occurred_at DESC LIMIT 1', [$action]));

        return [...$row, 'changes' => Json\typed($row['changes'], Type\dict(Type\string(), Type\mixed()))];
    }

    /** @return list<string> */
    private function emailedAbout(string $subjectKey): array
    {
        $subject = self::service(UserMailer::class)->line($subjectKey, 'en', ['organisation' => 'Ìrè Events']);

        return Vec\map(
            Vec\filter(self::getMailerMessages(), static fn (object $message): bool => $message instanceof Email && $subject === $message->getSubject()),
            static fn (object $message): string => Type\instance_of(Email::class)->coerce($message)->getTo()[0]->getAddress(),
        );
    }

    private function used(string $kind, int $quantity, int $credits, string $at): void
    {
        $id = Uuid::v7()->toRfc4122();
        self::em()->getConnection()->executeStatement(
            <<<'SQL'
                INSERT INTO usage_records (id, organisation_id, billing_account_id, kind, key_scope, idempotency_key, quantity, occurred_at, period_start, paid_by, included_quantity, credits_taken, credits_per_unit, line)
                VALUES (:id, :organisation, :account, :kind, :scope, :id, :quantity, :at, :at, 'credits', 0, :taken, 1, 'other')
                SQL,
            [
                'id' => $id,
                'organisation' => $this->organisation->getId()->toRfc4122(),
                'account' => $this->account->toRfc4122(),
                'kind' => $kind,
                'scope' => 'ai_request' === $kind ? $kind : 'message',
                'quantity' => $quantity,
                'at' => new DateTimeImmutable($at)->format('Y-m-d H:i:s'),
                'taken' => $credits,
            ],
        );
        // Bought first, so the line spends credits the account holds.
        self::service(CreditLedger::class)->write($this->account, $this->organisation->getId(), CreditLedgerKind::Bought, $credits, 'bought/' . $id, new DateTimeImmutable($at));
        self::service(CreditLedger::class)->write($this->account, $this->organisation->getId(), CreditLedgerKind::Used, -$credits, 'usage/' . $id, new DateTimeImmutable($at));
    }

    /** Ìrè Events in London and Ìrè Lagos on one account; London's 6 Dec line took 50, its 7 Dec line 40, and Lagos's 7 Dec line 60 (sc-169340). */
    private function londonAndLagos(bool $large = false): Organisation
    {
        self::em()->getConnection()->executeStatement("UPDATE organisations SET timezone = 'Europe/London' WHERE id = ?", [$this->organisation->getId()->toRfc4122()]);
        $lagos = $this->secondOrganisationOnTheAccount();

        if ($large) {
            $this->used('whatsapp', 10_000, 20_000, '2026-12-06T23:30:00Z');

            return $lagos;
        }

        $this->used('whatsapp', 10, 20, '2026-12-06T23:30:00Z');
        $this->used('whatsapp', 15, 30, '2026-12-06T10:00:00Z');
        $this->used('whatsapp', 20, 40, '2026-12-07T12:00:00Z');

        return $lagos;
    }

    private function leftOn(Organisation $organisation, string $key): int
    {
        return Type\int()->coerce(Type\dict(Type\string(), Type\mixed())->coerce($this->lineOf($this->read($this->pathOf($organisation)), $key)['creditBack'])['left']);
    }

    private function pathOf(Organisation $organisation): string
    {
        return '/api/support/organisations/' . $organisation->getId()->toRfc4122() . '/billing/credits';
    }

    private function heldDelivery(string $createdAt): string
    {
        $id = Uuid::v7()->toRfc4122();
        self::em()->getConnection()->executeStatement(
            <<<'SQL'
                WITH s AS (
                    INSERT INTO scheduled_notifications (id, type, cancellation_key, source_id, trigger, due_at, audience, payload, priority, status, created_at, organisation_id)
                    VALUES (gen_random_uuid(), 'guest.message', :source, :source, '{}', :at, '{}', '{}', 0, 'fanned_out', :at, :organisation)
                    RETURNING id
                )
                INSERT INTO notification_deliveries (id, scheduled_notification_id, type, source_id, recipient_kind, recipient_id, channel, priority, status, held, due_at, next_attempt_at, attempts, created_at)
                SELECT :id, s.id, 'guest.message', :source, 'guest', gen_random_uuid(), 'whatsapp', 0, 'pending', 'credits', :at, '2027-01-01 00:00:00', 0, :at FROM s
                SQL,
            ['id' => $id, 'source' => Uuid::v7()->toRfc4122(), 'at' => $createdAt, 'organisation' => $this->organisation->getId()->toRfc4122()],
        );

        return $id;
    }

    private function secondOrganisationOnTheAccount(): Organisation
    {
        $other = self::service(OrganisationFounder::class)->found($this->ownerOf(), 'Ìrè Lagos', 'NG', 'Africa/Lagos');
        self::em()->flush();
        self::em()->getConnection()->executeStatement('UPDATE subscriptions SET billing_account_id = ? WHERE organisation_id = ?', [$this->account->toRfc4122(), $other->getId()->toRfc4122()]);
        self::em()->clear();

        return $other;
    }

    private function ownerOf(): User
    {
        return Type\instance_of(User::class)->coerce(self::em()->getRepository(User::class)->findOneBy(['name' => 'Funmi Adeyemi']));
    }

    private function accountOf(Organisation $organisation): Uuid
    {
        return Uuid::fromString(Type\string()->coerce(self::em()->getConnection()->fetchOne('SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?', [$organisation->getId()->toRfc4122()])));
    }

    private function rows(string $sql): int
    {
        return Type\int()->coerce(self::em()->getConnection()->fetchOne($sql));
    }

    private function staff(string $address, string $name): User
    {
        $user = $this->account($address, $name);
        self::onboard($user, withOrganisation: false);
        self::em()->persist(new SupportGrant($user, SupportPermission::Billing));
        self::em()->flush();

        return $user;
    }

    /** @return array<string, mixed> */
    private function body(): array
    {
        return Json\typed((string) $this->client->getResponse()->getContent(), Type\dict(Type\string(), Type\mixed()));
    }

    private function path(): string
    {
        return '/api/support/organisations/' . $this->organisation->getId()->toRfc4122() . '/billing/credits';
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::em()->flush();

        return $user;
    }

    private function signIn(User $user): void
    {
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($user));
    }
}
