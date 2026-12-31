<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Account\BillingAccountMoves;
use App\Domain\Billing\Credits\CreditLedger;
use App\Domain\Billing\Credits\IncludedCredits;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\CreditLedgerKind;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Enum\UsageKind;
use App\Integrations\Paddle\PaddleApi;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\ScriptedPaymentProvider;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

/** One billing account pays for several organisations, with pooled credits (sc-3944). */
final class BillingAccountMovesTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;
    private Organisation $ire;
    private Organisation $acme;
    private ScriptedPaymentProvider $provider;

    protected function setUp(): void
    {
        parent::setUp();

        self::mockTime(new DateTimeImmutable('2026-12-01T09:00:00Z'));
        $this->owner = $this->account('folake@ire.events');
        self::onboard($this->owner, withOrganisation: false);
        $this->ire = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'US', 'America/New_York');
        $this->acme = self::service(OrganisationFounder::class)->found($this->owner, 'Acme Events', 'US', 'America/New_York');
        self::em()->flush();
        $this->provider = new ScriptedPaymentProvider();
        $this->client->disableReboot();
        self::getContainer()->set(PaddleApi::class, $this->provider);
        $this->paying($this->ire, '2026-12-02T09:00:00Z');
        $this->withMethod($this->ire);
        $this->paying($this->acme, '2026-12-14T09:00:00Z');
        $this->signIn($this->owner);
    }

    #[Test]
    public function anOrganisationAloneShowsOneRowWithAddAndJoiningInTheSameCurrencyMovesAtItsRenewal(): void
    {
        self::assertSame(['add', [['Ìrè Events', true, null, null]]], $this->card($this->ire));
        self::assertSame([['Acme Events', 'enterprise', false, '2026-12-14T09:00:00+00:00', 24900, 24900]], $this->candidates($this->ire));

        $this->join($this->ire, $this->acme);
        self::assertResponseStatusCodeSame(201);
        self::assertSame(['kind' => 'joins', 'at' => '2026-12-14T09:00:00+00:00'], $this->answer()['line']);
        self::assertSame([['Acme Events', 'USD', 24900]], $this->provider->moved, 'billed to the account from now, nothing charged for the change');
        self::assertSame([['Ìrè Events', true, null, null], ['Acme Events', false, ['kind' => 'joins', 'at' => '2026-12-14T09:00:00+00:00'], 'cancelJoin']], $this->card($this->ire)[1]);
        self::assertSame([], $this->candidates($this->ire), 'already joining, so not listed again');

        $acmeAccount = $this->accountOf($this->acme);
        $this->grant($acmeAccount, 400);
        self::mockTime(new DateTimeImmutable('2026-12-14T09:00:00Z'));
        self::assertSame(1, $this->carryOut());

        self::assertSame($this->accountOf($this->ire), $this->accountOf($this->acme));
        self::assertNotNull(self::connection()->fetchOne('SELECT closed_at FROM billing_accounts WHERE id = ?', [$acmeAccount]), 'it pays for no organisation now');
        self::assertSame([['moved', -400]], $this->ledger($acmeAccount));
        self::assertSame([['moved', 400]], $this->ledger($this->accountOf($this->ire)), 'as credits, one line each side');
        self::assertSame(2, $this->organisationsOn($this->ire));
        self::assertSame(
            [BillingAccountMoves::JOIN_CHOSEN, BillingAccountMoves::JOINED],
            $this->history($this->acme),
        );
        self::assertSame([BillingAccountMoves::JOIN_CHOSEN_HERE, BillingAccountMoves::JOINED_HERE], $this->history($this->ire));
        self::assertSame([$this->owner->getId()->toRfc4122(), null], $this->actors($this->acme), 'a person chose it; the renewal names nobody');
        self::assertCount(1, $this->mails(), 'one owner of both organisations, told once');
    }

    #[Test]
    public function joiningFromAnotherCurrencyTakesTheAccountsCurrencyAtItsListPrice(): void
    {
        $maison = $this->found('Maison Lumière', 'FR', 'Europe/Paris');
        self::em()->flush();
        $this->paying($maison, '2027-01-06T09:00:00Z');

        self::assertContains(['Maison Lumière', 'enterprise', false, '2027-01-06T09:00:00+00:00', 22900, 24900], $this->candidates($this->ire));

        $this->join($this->ire, $maison);
        self::assertResponseStatusCodeSame(201);
        self::assertSame([['Maison Lumière', 'USD', 24900]], $this->provider->moved);
        self::assertStringContainsString('From ', $this->mailBodies()[0]);
        self::assertStringContainsString("USD\u{a0}249.00 a month", $this->mailBodies()[0]);
    }

    #[Test]
    public function aPastDueOrganisationJoinsAtItsFirstRenewalAfterThePaymentIsSettled(): void
    {
        self::connection()->executeStatement("UPDATE subscriptions SET status = 'past_due', past_due_since = NOW() WHERE organisation_id = ?", [$this->acme->getId()->toRfc4122()]);
        self::em()->clear();

        self::assertSame([['Acme Events', 'enterprise', true, null, 24900, 24900]], $this->candidates($this->ire));
        $this->join($this->ire, $this->acme);
        self::assertSame(['kind' => 'joinsOpen'], $this->answer()['line']);
        self::assertSame([], $this->provider->moved, 'the provider can’t change a past-due subscription');

        self::mockTime(new DateTimeImmutable('2026-12-20T09:00:00Z'));
        self::assertSame(0, $this->carryOut());
        self::connection()->executeStatement("UPDATE subscriptions SET status = 'active', past_due_since = NULL, period_end = '2027-01-14 09:00:00' WHERE organisation_id = ?", [$this->acme->getId()->toRfc4122()]);
        self::em()->clear();
        self::assertSame(0, $this->carryOut());

        self::assertCount(1, $this->provider->moved);
        self::assertSame(['kind' => 'joins', 'at' => '2027-01-14T09:00:00+00:00'], $this->card($this->ire)[1][1][2]);
    }

    #[Test]
    public function anOrganisationOnFreeJoinsNow(): void
    {
        $ireti = $this->found('Ireti Studio', 'US', 'America/New_York');
        self::em()->flush();

        $this->join($this->ire, $ireti);
        self::assertResponseStatusCodeSame(201);
        self::assertNull($this->answer()['line']);
        self::assertSame($this->accountOf($this->ire), $this->accountOf($ireti));
        self::assertSame([], $this->provider->moved);
    }

    #[Test]
    public function anOrganisationOnFreePaysSeparatelyAtOnceAndEveryOwnerIsToldOnce(): void
    {
        $this->joined();
        $ireti = $this->found('Ireti Studio', 'US', 'America/New_York');
        $this->join($this->ire, $ireti);
        $this->ownerOf($ireti, 'tunde@ireti.studio');
        $shared = $this->accountOf($this->ire);
        $this->grant($shared, 300);
        $before = Iter\count($this->mails());

        $this->paySeparately($this->ire, $ireti);
        self::assertResponseIsSuccessful();
        self::assertNull($this->answer()['at']);

        self::assertNotSame($shared, $this->accountOf($ireti), 'on an account of its own straight away');
        self::assertNull(self::connection()->fetchOne('SELECT payment_method_type FROM billing_accounts WHERE id = ?', [$this->accountOf($ireti)]));
        self::assertSame('free', $this->plan($ireti));
        self::assertSame([], $this->ledger($shared), 'no credits move back');
        self::assertSame(300, $this->credits($this->ire)[0]);
        self::assertSame([], $this->provider->moved, 'nothing charged');
        self::assertFalse(self::connection()->fetchOne('SELECT id FROM billing_account_moves'), 'nothing left waiting for a minute’s job');
        self::assertSame([['Ìrè Events', true, null, 'paySeparately'], ['Acme Events', false, null, 'paySeparately']], $this->card($this->ire)[1], 'its row is gone');
        self::assertSame(['needsMethod', [['Ireti Studio', true, null, null]]], $this->card($ireti));

        self::assertSame([BillingAccountMoves::JOIN_CHOSEN, BillingAccountMoves::LEAVE_CHOSEN], $this->history($ireti));
        self::assertSame([BillingAccountMoves::LEAVE_CHOSEN_HERE], Vec\filter($this->history($this->ire), self::leaving(...)));
        self::assertSame([], Vec\filter($this->history($this->acme), self::leaving(...)), 'chosen from Ìrè Events, so Acme Events has no line of its own');
        self::assertSame(0, $this->carryOut(), 'no "at its renewal" line to write');
        self::assertNotContains(BillingAccountMoves::LEFT, $this->history($ireti));

        self::assertSame(['Ireti Studio now pays separately', 'Ireti Studio now pays separately'], Vec\drop($this->mails(), $before), 'each owner once, Folake owning all three');
        $body = Vec\drop($this->mailBodies(), $before)[0];
        self::assertStringContainsString('Ireti Studio now pays on its own, on Free. The credits stay on the shared account.', $body);
        self::assertStringNotContainsString('renewal', $body);

        $this->keep($this->ire, $ireti);
        self::assertSame([409, 'paid_separately'], $this->refusal(), 'a page left open from before');
        self::assertSame('2026-12-01T09:00:00+00:00', $this->answer()['since']);

        $this->paySeparately($this->ire, $ireti);
        self::assertResponseIsSuccessful('a second press from that page gets the answer the first one did');
        self::assertNull($this->answer()['at']);
        self::assertSame([BillingAccountMoves::JOIN_CHOSEN, BillingAccountMoves::LEAVE_CHOSEN], $this->history($ireti), 'and nothing is done twice');
        self::assertCount(2, Vec\drop($this->mails(), $before));
    }

    #[Test]
    public function anOrganisationOnFreeThatLeavesTwiceInAMonthTakesItsOpenMonthBothTimes(): void
    {
        $ireti = $this->found('Ireti Studio', 'US', 'America/New_York');
        $this->join($this->ire, $ireti);
        $shared = $this->accountOf($this->ire);
        $month = 50;
        $this->includedMonth($shared, $ireti, $month);

        $this->paySeparately($this->ire, $ireti);
        self::assertResponseIsSuccessful();
        self::assertSame($month, $this->credits($ireti)[0]);

        $this->join($this->ire, $ireti);
        self::assertSame($shared, $this->accountOf($ireti));

        $this->paySeparately($this->ire, $ireti);
        self::assertResponseIsSuccessful();
        self::assertNotSame($shared, $this->accountOf($ireti));
        self::assertSame($month, $this->credits($ireti)[0], 'the same open month moves out a second time');
        self::assertSame([['included', $month], ['moved', -$month], ['moved', $month], ['moved', -$month]], $this->ledger($shared));
    }

    #[Test]
    public function creditsAnEndedMonthKeepsForAHoldLapseOnTheAccountItsOrganisationLeft(): void
    {
        $ireti = $this->found('Ireti Studio', 'US', 'America/New_York');
        $this->join($this->ire, $ireti);
        $shared = $this->accountOf($this->ire);
        $this->includedMonth($shared, $ireti, 3000);
        self::connection()->transactional(static fn () => self::service(CreditLedger::class)->used(Uuid::fromString($shared), $ireti->getId(), 48, 'usage/' . Uuid::v7()->toRfc4122()));
        $meter = self::service(UsageMeter::class);
        $hold = $meter->reserve($ireti->getId(), new MeteredUse(UsageKind::Sms, 2, 'US'))->reservationId;
        self::assertTrue($meter->handOff($hold));
        self::service(IncludedCredits::class)->planEnded(self::service(SubscriptionRepository::class)->findCurrentOf($ireti->getId()));
        $this->grant($shared, 300);
        $sharedLines = [['included', 3000], ['used', -48], ['lapsed', -2948]];
        self::assertSame($sharedLines, $this->ledger($shared));

        $this->paySeparately($this->ire, $ireti);
        self::assertResponseIsSuccessful();
        $own = $this->accountOf($ireti);
        self::assertNotSame($shared, $own);
        self::assertSame([[304, 4], [0, 0]], [$this->balanceAndHeld($shared), $this->balanceAndHeld($own)]);
        self::assertSame([false], $meter->forecast($ireti->getId(), [new MeteredUse(UsageKind::Sms, 1, 'US')], [$hold])->covered, 'the hold gives nothing back to the new account');

        $meter->release($hold);

        self::assertSame([[300, 0], [0, 0]], [$this->balanceAndHeld($shared), $this->balanceAndHeld($own)], 'the pack is whole, and nothing more');
        self::assertSame([...$sharedLines, ['lapsed', -4]], $this->ledger($shared));
        self::assertSame([], $this->ledger($own));
    }

    #[Test]
    public function aPaidOrganisationWithNoRenewalDateStillWaitsToLeave(): void
    {
        $this->joined();
        self::connection()->executeStatement('UPDATE subscriptions SET period_end = NULL WHERE organisation_id = ?', [$this->acme->getId()->toRfc4122()]);
        self::em()->clear();
        $shared = $this->accountOf($this->ire);

        $this->paySeparately($this->ire, $this->acme);
        self::assertResponseIsSuccessful();
        self::assertSame(['at' => '2026-12-01T09:00:00+00:00'], $this->answer());
        self::assertSame($shared, $this->accountOf($this->acme), 'only a Free organisation leaves at once');
        self::assertSame([['kind' => 'leaves', 'at' => '2026-12-01T09:00:00+00:00'], 'keep'], $this->row($this->ire, 'Acme Events'));
    }

    #[Test]
    public function anOrganisationOnFreePayingSeparatelyFromItsOwnRowHasItsOwnAccountAtOnce(): void
    {
        $ireti = $this->found('Ireti Studio', 'US', 'America/New_York');
        $this->join($this->ire, $ireti);

        $this->paySeparately($ireti, $ireti);
        self::assertResponseIsSuccessful();
        self::assertNull($this->answer()['at']);
        self::assertSame(['needsMethod', [['Ireti Studio', true, null, null]]], $this->card($ireti));
        self::assertSame([['Ìrè Events', true, null, null]], $this->card($this->ire)[1]);
        self::assertSame([BillingAccountMoves::JOIN_CHOSEN, BillingAccountMoves::LEAVE_CHOSEN], $this->history($ireti));
        self::assertSame([BillingAccountMoves::JOIN_CHOSEN_HERE], $this->history($this->ire), 'chosen from the leaving side, so the account’s other line is not written');
    }

    #[Test]
    public function theOneBalanceIsSeenFromEveryOrganisationAndASendFromOneLowersItForAll(): void
    {
        $this->joined();
        $account = Uuid::fromString($this->accountOf($this->ire));
        $this->grant($this->accountOf($this->ire), 1000);

        self::assertSame([1000, 2], $this->credits($this->ire));
        self::assertSame([1000, 2], $this->credits($this->acme));

        self::service(CreditLedger::class)->used($account, $this->acme->getId(), 30, 'used/test');

        self::assertSame([970, 2], $this->credits($this->ire));
        self::assertSame([970, 2], $this->credits($this->acme));
    }

    #[Test]
    public function eachOrganisationKeepsItsOwnPlanAndLimits(): void
    {
        $ireti = $this->found('Ireti Studio', 'US', 'America/New_York');
        self::em()->flush();
        $this->join($this->ire, $ireti);

        self::assertSame(['enterprise', 'free'], [$this->plan($this->ire), $this->plan($ireti)]);
        self::assertSame([null, 2], [$this->liveEventsAllowed($this->ire), $this->liveEventsAllowed($ireti)]);
    }

    #[Test]
    public function paySeparatelyWorksFromEitherSideAndOnlyTheSideThatAskedKeepsIt(): void
    {
        $this->joined();
        $acmeOnly = $this->ownerOf($this->acme, 'sade@acme.events');

        $this->paySeparately($this->ire, $this->acme);
        self::assertResponseIsSuccessful();
        self::assertSame(['at' => '2026-12-14T09:00:00+00:00'], $this->answer());
        self::assertSame([['kind' => 'leaves', 'at' => '2026-12-14T09:00:00+00:00'], 'keep'], $this->row($this->ire, 'Acme Events'), 'from the side that asked');

        $this->signIn($acmeOnly);
        self::assertNull($this->row($this->acme, 'Acme Events')[1], 'nothing to press from the other side');
        $this->keep($this->acme, $this->acme);
        self::assertSame([403, 'billing_manage_required'], $this->refusal());
        self::assertSame('another', $this->answer()['chosenBy'], 'so the leaving side is told to ask the account');

        $this->signIn($this->owner);
        $this->keep($this->ire, $this->acme);
        self::assertResponseStatusCodeSame(204);
        self::assertSame([null, 'paySeparately'], $this->row($this->ire, 'Acme Events'), 'the row loses its line and gets Pay separately back');
        $this->keep($this->ire, $this->acme);
        self::assertSame([409, 'already_staying'], $this->refusal());

        $this->signIn($acmeOnly);
        $this->paySeparately($this->acme, $this->acme);
        self::assertResponseIsSuccessful();
        self::assertSame('keep', $this->row($this->acme, 'Acme Events')[1], 'it asked for itself, so it may keep itself');

        $this->signIn($this->ownerOf($this->ire, 'kemi@ire.events'));
        $this->keep($this->ire, $this->acme);
        self::assertSame([403, 'billing_manage_required'], $this->refusal());
        self::assertSame('itself', $this->answer()['chosenBy'], 'so the account is told only Acme may keep it');

        self::mockTime(new DateTimeImmutable('2026-12-14T09:00:00Z'));
        self::assertSame(1, $this->carryOut());
        self::assertNotSame($this->accountOf($this->ire), $this->accountOf($this->acme));
        self::assertSame(1, $this->organisationsOn($this->acme));

        $this->signIn($this->owner);
        $this->keep($this->ire, $this->acme);
        self::assertSame([409, 'paid_separately'], $this->refusal());
        self::assertSame('2026-12-14T09:00:00+00:00', $this->answer()['since']);
        self::assertSame(
            [BillingAccountMoves::JOIN_CHOSEN, BillingAccountMoves::JOINED, BillingAccountMoves::LEAVE_CHOSEN, BillingAccountMoves::LEAVE_WITHDRAWN, BillingAccountMoves::LEAVE_CHOSEN, BillingAccountMoves::LEFT],
            $this->history($this->acme),
        );
    }

    #[Test]
    public function paySeparatelyAskedThroughTheAccountsSideIsThatSidesToKeep(): void
    {
        $this->joined();
        $both = $this->member($this->acme, 'tunde@ire.events', SeededRole::Admin);
        $this->enrol($this->ire, $both, SeededRole::Owner);
        $acmeOnly = $this->ownerOf($this->acme, 'sade@acme.events');

        $this->signIn($both);
        $this->paySeparately($this->acme, $this->acme);
        self::assertResponseIsSuccessful();
        self::assertSame([BillingAccountMoves::LEAVE_CHOSEN_HERE], Vec\filter($this->history($this->ire), static fn (string $action): bool => BillingAccountMoves::LEAVE_CHOSEN_HERE === $action), 'Ìrè’s billing.manage let it through');
        self::assertSame('keep', $this->row($this->ire, 'Acme Events')[1]);

        $this->signIn($acmeOnly);
        $this->keep($this->acme, $this->acme);
        self::assertSame([403, 'billing_manage_required'], $this->refusal(), 'Acme’s managers never asked for it');
        self::assertSame('another', $this->answer()['chosenBy']);

        $this->signIn($both);
        $this->keep($this->ire, $this->acme);
        self::assertResponseStatusCodeSame(204, 'the person who asked can undo it');
    }

    #[Test]
    public function anOrganisationJoiningAnotherAccountIsNotPaidSeparatelyAndCountsAsLeaving(): void
    {
        $this->joined();
        $lagos = $this->found('Lagos Supper Club', 'US', 'America/New_York');
        $this->paying($lagos, '2026-12-20T09:00:00Z');
        $this->withMethod($lagos);

        $this->join($lagos, $this->acme);
        self::assertResponseStatusCodeSame(201);
        self::assertSame([null, null], $this->row($this->ire, 'Acme Events'), 'its move is to another account, so nothing to press here');

        $this->paySeparately($this->ire, $this->acme);
        self::assertSame([409, 'already_on_account'], $this->refusal());
        self::assertNull($this->row($this->ire, 'Ìrè Events')[1], 'the only organisation staying');
        $this->paySeparately($this->ire, $this->ire);
        self::assertSame([409, 'only_organisation'], $this->refusal());

        self::assertSame([], Vec\filter($this->history($this->acme), static fn (string $action): bool => BillingAccountMoves::LEAVE_CHOSEN === $action));
        self::assertSame([], Vec\filter($this->history($this->ire), static fn (string $action): bool => BillingAccountMoves::LEAVE_CHOSEN === $action));
    }

    #[Test]
    public function anOrganisationCannotJoinAnotherAccountOnceEveryoneElseOnItsAccountPaysSeparately(): void
    {
        $this->joined();
        $lagos = $this->found('Lagos Supper Club', 'US', 'America/New_York');
        $this->paying($lagos, '2026-12-20T09:00:00Z');
        $this->withMethod($lagos);

        $this->paySeparately($this->ire, $this->ire);
        self::assertResponseIsSuccessful();
        $before = [$this->accountOf($this->acme), $this->history($this->acme)];

        $this->join($lagos, $this->acme);
        self::assertSame([409, 'already_on_account'], $this->refusal(), 'its account would be left paying for nobody and close onto Ìrè');
        self::assertSame($before, [$this->accountOf($this->acme), $this->history($this->acme)]);
    }

    #[Test]
    public function keepForAnOrganisationThatNeverLeftThisAccountIsNotFound(): void
    {
        $ngozi = $this->account('ngozi@lagos.club');
        self::onboard($ngozi, withOrganisation: false);
        $other = self::service(OrganisationFounder::class)->found($ngozi, 'Lagos Supper Club', 'US', 'America/New_York');
        self::em()->flush();

        $this->keep($this->ire, $other);
        self::assertSame([404, 'not_found'], $this->refusal());
        self::assertArrayNotHasKey('since', $this->answer());

        $this->join($this->ire, $this->acme);
        self::mockTime(new DateTimeImmutable('2026-12-14T09:00:00Z'));
        $this->carryOut();
        $this->keep($this->ire, $this->acme);
        self::assertSame([409, 'already_staying'], $this->refusal());

        $lagos = self::em()->find(User::class, $ngozi->getId()) ?? self::fail('Gone.');
        $this->signIn($lagos);
        $this->keep($other, $this->acme);
        self::assertSame([404, 'not_found'], $this->refusal(), 'it moved between other accounts, never off this one');
        self::assertArrayNotHasKey('since', $this->answer());
    }

    #[Test]
    public function aJoinCancelledLeavesTheOrganisationWhereItWasAndChargesNothing(): void
    {
        $this->join($this->ire, $this->acme);
        $before = $this->accountOf($this->acme);

        $this->request('DELETE', $this->ire, '/organisations/' . $this->acme->getId()->toRfc4122() . '/join');
        self::assertResponseStatusCodeSame(204);
        self::assertSame([['Acme Events', 'USD', 24900], ['Acme Events', 'USD', 24900]], $this->provider->moved, 'told back to its own account');
        self::assertSame($before, $this->accountOf($this->acme));
        self::assertSame([['Ìrè Events', true, null, null]], $this->card($this->ire)[1]);

        $this->request('DELETE', $this->ire, '/organisations/' . $this->acme->getId()->toRfc4122() . '/join');
        self::assertSame([409, 'nothing_waiting'], $this->refusal());
        self::assertSame([BillingAccountMoves::JOIN_CHOSEN, BillingAccountMoves::JOIN_CANCELLED], $this->history($this->acme));
        self::assertCount(2, $this->mails());
    }

    #[Test]
    public function eachRefusalChangesNothing(): void
    {
        $ngozi = $this->account('ngozi@lagos.club');
        self::onboard($ngozi, withOrganisation: false);
        $other = self::service(OrganisationFounder::class)->found($ngozi, 'Lagos Supper Club', 'US', 'America/New_York');
        self::em()->flush();

        $this->join($this->ire, $other);
        self::assertSame([403, 'billing_manage_required'], $this->refusal(), 'no billing.manage in the other organisation');

        $this->join($this->ire, $this->ire);
        self::assertSame([409, 'already_on_account'], $this->refusal());

        self::connection()->executeStatement("UPDATE subscriptions SET source = 'invoice' WHERE organisation_id = ?", [$this->acme->getId()->toRfc4122()]);
        self::em()->clear();
        self::assertSame([], $this->candidates($this->ire), 'a contract is not listed');
        $this->join($this->ire, $this->acme);
        self::assertSame([409, 'on_contract'], $this->refusal());
        self::connection()->executeStatement("UPDATE subscriptions SET source = 'paddle' WHERE organisation_id = ?", [$this->acme->getId()->toRfc4122()]);

        self::connection()->executeStatement("UPDATE subscriptions SET status = 'read_only' WHERE organisation_id = ?", [$this->ire->getId()->toRfc4122()]);
        self::em()->clear();
        self::assertSame('settleFirst', $this->card($this->ire)[0]);
        $this->join($this->ire, $this->acme);
        self::assertSame([409, 'open_payment'], $this->refusal());
        self::connection()->executeStatement("UPDATE subscriptions SET status = 'active' WHERE organisation_id = ?", [$this->ire->getId()->toRfc4122()]);

        self::connection()->executeStatement('UPDATE billing_accounts SET payment_method_type = NULL WHERE id = ?', [$this->accountOf($this->ire)]);
        self::em()->clear();
        self::assertSame('needsMethod', $this->card($this->ire)[0]);
        $this->join($this->ire, $this->acme);
        self::assertSame([409, 'no_payment_method'], $this->refusal());

        $this->paySeparately($this->ire, $this->ire);
        self::assertSame([409, 'only_organisation'], $this->refusal());

        $admin = $this->member($this->ire, 'admin@ire.events', SeededRole::Admin);
        $this->signIn($admin);
        $this->paySeparately($this->ire, $this->ire);
        self::assertSame([403, 'billing_manage_required'], $this->refusal());
        self::assertNull($this->card($this->ire)[1][0][3], 'billing.read sees the rows and nothing to press');

        self::assertSame([], $this->provider->moved);
        self::assertSame([], $this->history($this->acme));
    }

    #[Test]
    public function addIsOfferedOnlyToSomeoneWhoManagesBillingHereEvenWhenTheyManageItElsewhereOnTheAccount(): void
    {
        $this->joined();
        $reader = $this->member($this->ire, 'reader@ire.events', SeededRole::Admin);
        $this->enrol($this->acme, $reader, SeededRole::Owner);
        $this->signIn($reader);

        self::assertSame('none', $this->card($this->ire)[0], 'billing.read here, billing.manage only in Acme');
        self::assertSame('add', $this->card($this->acme)[0]);
    }

    #[Test]
    public function anInvoiceListForSeveralOrganisationsNamesEachSubscriptionsOrganisation(): void
    {
        $this->joined();
        $account = $this->accountOf($this->ire);
        $this->invoice($account, 'txn_1', 'enterprise', $this->ire);
        $this->invoice($account, 'txn_2', 'enterprise', $this->acme);
        $this->invoice($account, 'txn_3', null, null, 5000);

        $this->request('GET', $this->acme, '', '/api/orgs/' . $this->acme->getId()->toRfc4122() . '/billing/invoices');
        $listed = Type\shape(['invoices' => Type\vec(Type\shape(['number' => Type\string(), 'organisation' => Type\nullable(Type\string())], true))], true)->coerce($this->answer());
        self::assertSame(
            [['txn_3', null], ['txn_2', 'Acme Events'], ['txn_1', 'Ìrè Events']],
            Vec\map($listed['invoices'], static fn (array $invoice): array => [$invoice['number'], $invoice['organisation']]),
        );
    }

    #[Test]
    public function anAccountPayingForOneOrganisationReadsAsBefore(): void
    {
        $this->invoice($this->accountOf($this->ire), 'txn_1', 'enterprise', $this->ire);

        self::assertSame([0, 1], $this->credits($this->ire));
        $this->request('GET', $this->ire, '', '/api/orgs/' . $this->ire->getId()->toRfc4122() . '/billing/invoices');
        self::assertSame([null], Vec\map(Type\shape(['invoices' => Type\vec(Type\shape(['organisation' => Type\nullable(Type\string())], true))], true)->coerce($this->answer())['invoices'], static fn (array $invoice): ?string => $invoice['organisation']));
    }

    private function found(string $name, string $country, string $timezone): Organisation
    {
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('Gone.');
        $organisation = self::service(OrganisationFounder::class)->found($owner, $name, $country, $timezone);
        self::em()->flush();

        return $organisation;
    }

    private function joined(): void
    {
        $this->join($this->ire, $this->acme);
        self::mockTime(new DateTimeImmutable('2026-12-01T09:00:00Z'));
        self::connection()->executeStatement('UPDATE billing_account_moves SET due_at = ?', ['2026-12-01 09:00:00']);
        self::assertSame(1, $this->carryOut());
        self::connection()->executeStatement("UPDATE subscriptions SET period_end = '2026-12-14 09:00:00' WHERE organisation_id = ?", [$this->acme->getId()->toRfc4122()]);
        self::connection()->executeStatement('DELETE FROM audit_entries WHERE action = ?', [BillingAccountMoves::JOINED_HERE]);
        self::em()->clear();
        $this->provider->moved = [];
    }

    private function paying(Organisation $organisation, string $renews): void
    {
        self::connection()->executeStatement(
            "UPDATE subscriptions SET plan = 'enterprise', status = 'active', source = 'paddle', external_ref = :ref, billing_interval = 'month', period_end = :renews WHERE organisation_id = :organisation",
            ['ref' => 'sub_' . $organisation->getId()->toRfc4122(), 'renews' => new DateTimeImmutable($renews)->format('Y-m-d H:i:s'), 'organisation' => $organisation->getId()->toRfc4122()],
        );
        self::em()->clear();
    }

    private function withMethod(Organisation $organisation): void
    {
        self::connection()->executeStatement("UPDATE billing_accounts SET payment_method_type = 'card', card_brand = 'visa', card_last4 = '5556' WHERE id = ?", [$this->accountOf($organisation)]);
        self::em()->clear();
    }

    private function grant(string $account, int $credits): void
    {
        self::service(CreditLedger::class)->write(Uuid::fromString($account), null, CreditLedgerKind::Granted, $credits, 'test/' . Uuid::v7()->toRfc4122());
    }

    private function includedMonth(string $account, Organisation $organisation, int $credits): void
    {
        $grant = Uuid::v7()->toRfc4122();
        self::connection()->executeStatement(
            "INSERT INTO included_credit_grants (id, billing_account_id, organisation_id, period_start, period_end, amount, used) VALUES (?, ?, ?, '2026-12-01 00:00:00', '2027-01-01 00:00:00', ?, 0)",
            [$grant, $account, $organisation->getId()->toRfc4122(), $credits],
        );
        self::service(CreditLedger::class)->write(Uuid::fromString($account), $organisation->getId(), CreditLedgerKind::Included, $credits, 'included/' . $grant);
    }

    private function invoice(string $account, string $ref, ?string $plan, ?Organisation $organisation, ?int $credits = null): void
    {
        static $at = 0;
        ++$at;
        self::connection()->executeStatement(
            'INSERT INTO invoices (id, billing_account_id, provider_ref, number, issued_at, contract, plan, billing_interval, credits, total, currency, status, provider_updated_at, organisation_id, created_at, updated_at)
             VALUES (:id, :account, :ref, :ref, :issued, false, :plan, :interval, :credits, 24900, \'USD\', \'paid\', NOW(), :organisation, NOW(), NOW())',
            [
                'id' => Uuid::v7()->toRfc4122(),
                'account' => $account,
                'ref' => $ref,
                'issued' => '2026-11-' . (10 + $at) . ' 09:00:00',
                'plan' => $plan,
                'interval' => null === $plan ? null : 'month',
                'credits' => $credits,
                'organisation' => $organisation?->getId()->toRfc4122(),
            ],
        );
    }

    private function carryOut(): int
    {
        self::service(IncludedCredits::class)->lapseEnded();
        $done = self::service(BillingAccountMoves::class)->carryOutDue();
        self::em()->clear();

        return $done;
    }

    private function join(Organisation $here, Organisation $joining): void
    {
        $this->client->jsonRequest('POST', $this->path($here, '/organisations'), ['organisationId' => $joining->getId()->toRfc4122()]);
        self::em()->clear();
    }

    private function paySeparately(Organisation $here, Organisation $leaving): void
    {
        $this->request('POST', $here, '/organisations/' . $leaving->getId()->toRfc4122() . '/leave');
    }

    private function keep(Organisation $here, Organisation $leaving): void
    {
        $this->request('DELETE', $here, '/organisations/' . $leaving->getId()->toRfc4122() . '/leave');
    }

    private function request(string $method, Organisation $here, string $path, ?string $whole = null): void
    {
        $this->client->request($method, $whole ?? $this->path($here, $path));
        self::em()->clear();
    }

    /** @return array{0: string, 1: list<array{0: string, 1: bool, 2: mixed, 3: ?string}>} where Add stands, and each row: name, here, line, action */
    private function card(Organisation $here): array
    {
        $this->request('GET', $here, '/organisations');
        self::assertResponseIsSuccessful();
        $card = Type\shape([
            'add' => Type\string(),
            'organisations' => Type\vec(Type\shape(['name' => Type\string(), 'here' => Type\bool(), 'line' => Type\mixed(), 'action' => Type\nullable(Type\string())], true)),
        ], true)->coerce($this->answer());

        return [$card['add'], Vec\map($card['organisations'], static fn (array $row): array => [$row['name'], $row['here'], $row['line'], $row['action']])];
    }

    /** @return array{0: mixed, 1: ?string} the named row's line and what the reader may press on it */
    private function row(Organisation $here, string $name): array
    {
        foreach ($this->card($here)[1] as $row) {
            if ($name === $row[0]) {
                return [$row[2], $row[3]];
            }
        }

        self::fail($name . ' is not on the card.');
    }

    /** @return list<array{0: string, 1: string, 2: bool, 3: ?string, 4: ?int, 5: ?int}> */
    private function candidates(Organisation $here): array
    {
        $this->request('GET', $here, '/candidates');
        self::assertResponseIsSuccessful();
        $price = Type\nullable(Type\shape(['amount' => Type\int()], true));

        return Vec\map(
            Type\shape(['organisations' => Type\vec(Type\shape(['name' => Type\string(), 'plan' => Type\string(), 'open' => Type\bool(), 'joinsAt' => Type\nullable(Type\string()), 'price' => $price, 'priceHere' => $price], true))])->coerce($this->answer())['organisations'],
            static fn (array $one): array => [$one['name'], $one['plan'], $one['open'], $one['joinsAt'], $one['price']['amount'] ?? null, $one['priceHere']['amount'] ?? null],
        );
    }

    /** @return array{0: int, 1: int} the balance and how many organisations share it */
    private function credits(Organisation $organisation): array
    {
        $this->request('GET', $organisation, '', '/api/orgs/' . $organisation->getId()->toRfc4122() . '/billing/credits');
        self::assertResponseIsSuccessful();
        $credits = Type\shape(['balance' => Type\int(), 'organisations' => Type\int()], true)->coerce($this->answer());

        return [$credits['balance'], $credits['organisations']];
    }

    /** @return array{0: int, 1: int} */
    private function balanceAndHeld(string $account): array
    {
        return Type\shape([0 => Type\int(), 1 => Type\int()])->coerce(self::connection()->fetchNumeric('SELECT credit_balance, credits_held FROM billing_accounts WHERE id = ?', [$account]));
    }

    private function plan(Organisation $organisation): string
    {
        $this->request('GET', $organisation, '', '/api/orgs/' . $organisation->getId()->toRfc4122() . '/billing/plan');

        return Type\shape(['plan' => Type\string()], true)->coerce($this->answer())['plan'];
    }

    private function liveEventsAllowed(Organisation $organisation): ?int
    {
        $this->request('GET', $organisation, '', '/api/orgs/' . $organisation->getId()->toRfc4122() . '/billing/usage');

        return Type\shape(['liveEvents' => Type\shape(['allowed' => Type\nullable(Type\int())], true)], true)->coerce($this->answer())['liveEvents']['allowed'];
    }

    private function organisationsOn(Organisation $organisation): int
    {
        return Type\int()->coerce(self::connection()->fetchOne('SELECT count(*) FROM subscriptions WHERE billing_account_id = ?', [$this->accountOf($organisation)]));
    }

    private function accountOf(Organisation $organisation): string
    {
        return Type\string()->coerce(self::connection()->fetchOne('SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?', [$organisation->getId()->toRfc4122()]));
    }

    /** @return list<array{0: string, 1: int}> */
    private function ledger(string $account): array
    {
        return Vec\map(
            self::connection()->fetchAllAssociative("SELECT kind, credits FROM credit_ledger_entries WHERE billing_account_id = ? AND kind <> 'granted' ORDER BY occurred_at, id", [$account]),
            static fn (array $line): array => [Type\string()->coerce($line['kind']), Type\int()->coerce($line['credits'])],
        );
    }

    /** @return list<string> */
    private function history(Organisation $organisation): array
    {
        return Type\vec(Type\string())->coerce(self::connection()->fetchFirstColumn(
            "SELECT action FROM audit_entries WHERE organisation_id = ? AND action LIKE 'organisation.billing_%' ORDER BY occurred_at, id",
            [$organisation->getId()->toRfc4122()],
        ));
    }

    /** @return list<?string> */
    private function actors(Organisation $organisation): array
    {
        return Type\vec(Type\nullable(Type\string()))->coerce(self::connection()->fetchFirstColumn(
            "SELECT actor_id FROM audit_entries WHERE organisation_id = ? AND action LIKE 'organisation.billing_%' ORDER BY occurred_at, id",
            [$organisation->getId()->toRfc4122()],
        ));
    }

    /** @return list<string> each mail's subject */
    private function mails(): array
    {
        return Type\vec(Type\string())->coerce(self::connection()->fetchFirstColumn("SELECT payload->>'subject' FROM scheduled_notifications WHERE type = 'mail.billing_account' ORDER BY created_at, id"));
    }

    /** @return list<string> */
    private function mailBodies(): array
    {
        return Type\vec(Type\string())->coerce(self::connection()->fetchFirstColumn("SELECT payload::text FROM scheduled_notifications WHERE type = 'mail.billing_account' ORDER BY created_at, id"));
    }

    /** @return array{0: int, 1: ?string} */
    private function refusal(): array
    {
        $type = Type\shape(['type' => Type\string()], true)->coerce($this->answer())['type'];

        return [$this->client->getResponse()->getStatusCode(), Str\after_last($type, '/')];
    }

    /** @return array<string, mixed> */
    private function answer(): array
    {
        return Json\typed((string) $this->client->getResponse()->getContent(), Type\dict(Type\string(), Type\mixed()));
    }

    private function path(Organisation $here, string $path): string
    {
        return '/api/orgs/' . $here->getId()->toRfc4122() . '/billing/account' . $path;
    }

    private function account(string $address): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Folake', self::PASSWORD)->user;
        self::em()->flush();

        return $user;
    }

    private function ownerOf(Organisation $organisation, string $address): User
    {
        return $this->member($organisation, $address, SeededRole::Owner);
    }

    private function member(Organisation $organisation, string $address, SeededRole $as): User
    {
        $user = $this->account($address);
        self::onboard($user, withOrganisation: false);
        $this->enrol($organisation, $user, $as);

        return $user;
    }

    private function enrol(Organisation $organisation, User $user, SeededRole $as): void
    {
        $role = Type\instance_of(Role::class)->coerce(self::em()->getRepository(Role::class)->findOneBy(['organisation' => $organisation->getId(), 'seededAs' => $as]));
        $joined = self::em()->find(Organisation::class, $organisation->getId()) ?? self::fail('Gone.');
        self::service(MembershipMachine::class)->join($joined, $user, $role, MembershipStatus::Active, MembershipChannel::Invitation, $user);
        self::em()->flush();
    }

    private function signIn(User $user): void
    {
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($user));
    }

    private static function leaving(string $action): bool
    {
        return Str\contains($action, 'leave') || Str\contains($action, 'left');
    }

    private static function connection(): Connection
    {
        return self::em()->getConnection();
    }
}
