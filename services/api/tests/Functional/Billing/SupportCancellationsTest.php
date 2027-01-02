<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Organisation;
use App\Entity\SupportGrant;
use App\Entity\User;
use App\Enum\Plan;
use App\Enum\SubscriptionSource;
use App\Enum\SupportPermission;
use App\Integrations\Paddle\PaddleApi;
use App\Integrations\Paddle\PaddleInvoices;
use App\Integrations\Paddle\PaddleSubscriptions;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\FitsClientFixture;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\File;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Clock\Clock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

final class SupportCancellationsTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use FitsClientFixture;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';
    /** @mago-expect lint:no-literal-password */
    private const string SECRET = 'test-paddle-webhook-secret';

    private const array SENT = ['date' => '2026-11-10', 'time' => '10:00', 'zone' => 'Europe/London'];

    private User $ana;
    private User $ada;
    private Organisation $organisation;

    /** @var array<string, array<string, mixed>> each transaction as Paddle holds it */
    private array $transactions = [];

    /** @var list<string> each `METHOD /path` Paddle was asked */
    private array $asked = [];

    private int $events = 0;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-12-20T10:00:00Z'));
        self::getContainer()->set(PaddleApi::class, new PaddleApi(new MockHttpClient($this->paddle(...)), self::em(), self::service(PaddleSubscriptions::class), self::service(PaddleInvoices::class), self::service(ClockInterface::class), 'https://paddle.test', 'test-key'));
        $owner = $this->account('owner@ire.events', 'Funmi Adeyemi');
        self::onboard($owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($owner, 'Ìrè Events', 'GB', 'Europe/London');
        $this->ana = $this->staff('ana@soirely.test', 'Ana Lima');
        $this->ada = $this->staff('ada@soirely.test', 'Ada Okafor');
        $subscription = self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId());
        $subscription->changePlan(Plan::Enterprise, SubscriptionSource::Paddle);
        $subscription->linkToProvider(SubscriptionSource::Paddle, 'sub_1');
        self::em()->flush();
        $this->paid('nov', '2026-11-01', '2026-12-01');
        $this->signIn($this->ana);
    }

    #[Test]
    public function onlyBillingSupportReachesTheRecordAndNothingCreatesACaseByItself(): void
    {
        self::assertSame([], $this->read()['cases']);
        $this->adjusted('adj_01jet9m2p4r6t8v1x3z5b7d9f2', 'nov', 1000);
        $this->ended();
        $this->signIn($this->ana);
        self::assertSame([], $this->read()['cases']);

        $other = $this->account('someone@else.test', 'Somebody Else');
        self::onboard($other);
        $writer = $this->account('writer@soirely.test', 'No Billing');
        self::onboard($writer, withOrganisation: false);

        foreach ([$other, $writer, $this->ownerOf()] as $user) {
            $this->signIn($user);
            $this->client->request('GET', $this->path(''));
            self::assertResponseStatusCodeSame(404);
            $this->client->jsonRequest('POST', $this->path(''), ['form' => ['origin' => 'soirely']]);
            self::assertResponseStatusCodeSame(404);
        }

        $this->client->setServerParameter('HTTP_AUTHORIZATION', '');
        $this->client->request('GET', $this->path(''));
        self::assertResponseStatusCodeSame(401);
    }

    #[Test]
    public function theCardAnswersAsTheWebClientReadsIt(): void
    {
        $this->paid('dec', '2026-12-01', '2027-01-01', origin: 'subscription_recurring');
        $this->adjusted('adj_01jevc4e6g8j1m3p5r7t9v2x4z', 'nov', 500);
        $this->signIn($this->ana);
        $this->notice(['kind' => 'later_given', 'on' => '2026-11-20', 'source' => 'Ticket 2', 'dated' => '2026-11-02']);
        $first = self::text(self::rows($this->noticeOf('nov')['entries'])[0]['id'] ?? null);
        $this->notice(['kind' => 'later_given', 'on' => '2026-11-22', 'source' => 'Ticket 3', 'dated' => '2026-11-03', 'corrects' => $first, 'wrong' => 'Misread']);
        $this->record([...$this->form('dec'), 'date' => '2026-12-05', 'gotDate' => '2026-12-05', 'keptAt' => 'Ticket 12']);
        $id = self::text($this->case()['id']);
        $this->act('kept', ['amount' => '4', 'evidence' => 'Ticket 30']);
        $this->record([...$this->form('nov'), 'belongs' => $id, 'link' => 'Ticket 3']);
        $this->act('sent', [...self::SENT, 'date' => '2026-11-09', 'time' => '09:15', 'message' => '0', 'proof' => 'Ticket 4', 'why' => 'The first copy was cut off']);
        $this->act('handoff', ['how' => 'passed', 'date' => '2026-11-11', 'time' => '13:00']);
        $this->act('acknowledged', ['by' => 'paddle', 'date' => '2026-11-12', 'time' => '09:00', 'channel' => 'email', 'states' => '2026-11-12']);
        $this->act('kept', ['amount' => '4', 'evidence' => 'Ticket 31']);
        $this->act('follow', ['did' => 'legal', 'keptAt' => 'Ticket 5']);
        $this->act('close', ['what' => 'mistake', 'reason' => 'Nobody asked', 'keptAt' => 'Ticket 6']);
        $this->act('reopen', ['why' => 'The buyer called', 'keptAt' => 'Ticket 7']);

        $answer = $this->read();
        $fixture = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode(File\read(\dirname(__DIR__, 2) . '/Fixtures/SupportBilling/cancellations.json')));
        self::assertFits($fixture['card'] ?? null, $answer, 'cancellations');
        self::assertFits($fixture['notice'] ?? null, $this->noticeOf('nov'), 'notice');
    }

    #[Test]
    public function anotherOrganisationsCaseOrPurchaseIsNotFound(): void
    {
        $this->record();
        $id = $this->case()['id'];
        $elsewhere = self::service(OrganisationFounder::class)->found($this->ownerOf(), 'Elsewhere', 'GB', 'Europe/London');
        self::em()->flush();
        $path = '/api/support/organisations/' . $elsewhere->getId()->toRfc4122() . '/billing/';

        foreach ([
            ['cancellations', $this->form('nov')],
            ['cancellations/' . $id . '/follow', ['did' => 'legal', 'keptAt' => 'Ticket 9']],
            ['invoices/' . $this->invoiceId('nov') . '/notice-evidence', ['kind' => 'on_time', 'source' => 'Ticket', 'dated' => '2026-11-02']],
        ] as [$rest, $form]) {
            $this->client->jsonRequest('POST', $path . $rest, ['form' => $form]);
            self::assertResponseStatusCodeSame(404, $rest);
        }

        self::assertSame([], $this->case()['followUps']);

        $this->paid('theirs', '2026-11-02', '2026-12-02');
        self::em()->getConnection()->executeStatement('UPDATE invoices SET organisation_id = ? WHERE provider_ref = ?', [$elsewhere->getId()->toRfc4122(), 'txn_theirs']);
        $this->signIn($this->ana);
        $this->client->jsonRequest('POST', $this->path('/question'), ['form' => $this->form('theirs')]);
        self::assertResponseStatusCodeSame(404, 'question');
        $this->act('match', ['which' => 'other', 'outcome' => 'declined', 'payment' => $this->invoiceId('theirs'), 'adjustment' => 'adj_01jev3q5s7u9w2y4a6c8e1g3j5', 'amount' => '25'], status: 404);
    }

    #[Test]
    public function aPaymentListedForAnotherOrganisationOnTheAccountAsksWhatItsRefundIsFor(): void
    {
        $this->record();
        $id = $this->case()['id'];
        $account = self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId())->getBillingAccount();
        $this->organisation = self::service(OrganisationFounder::class)->found($this->ownerOf(), 'Elsewhere', 'GB', 'Europe/London');
        self::em()->flush();
        self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId())->payBy($account);
        self::em()->flush();

        self::assertSame($id, $this->invoice('nov')['cancellationId']);
        $this->client->jsonRequest('POST', '/api/support/organisations/' . $this->organisation->getId()->toRfc4122() . '/billing/invoices/' . $this->invoiceId('nov') . '/refunds', ['how' => 'part', 'amount' => '20', 'reason' => 'Ticket 1', 'cancellationId' => $id]);
        self::assertResponseStatusCodeSame(200);
    }

    #[Test]
    public function aSoirelyCaseRunsFromReceiptToSettledAndReopensOnANewLaterCharge(): void
    {
        self::assertSame('recorded', $this->record()[0]['code']);
        $case = $this->case();
        self::assertSame(['open', '2026-11-10', '2026-11-24', true], [$case['standing'], $case['effective'], $case['due']['on'], $case['due']['overdue']]);
        self::assertSame(['handoffWaiting', 'acknowledgedNot', 'endedNot', 'refundNone'], $this->left());

        $this->act('handoff', ['how' => 'failed', 'date' => '2026-11-10', 'time' => '12:00', 'why' => 'Ticket 7']);
        self::assertSame('handoffFailed', $this->left()[0]);
        $this->act('handoff', ['how' => 'passed', 'date' => '2026-11-10', 'time' => '13:00']);
        $this->act('acknowledged', ['by' => 'paddle', 'date' => '2026-11-12', 'time' => '09:00', 'channel' => 'email', 'states' => '2026-11-12']);
        self::assertSame(['acknowledgedOther', 'endedNot', 'refundNone'], $this->left());

        $this->ended('2026-11-13T08:00:00Z');
        $this->adjusted('adj_01jet9m2p4r6t8v1x3z5b7d9f2', 'nov', 3000);
        $this->signIn($this->ana);
        $case = $this->case();
        self::assertSame(['2026-11-13T08:00:00Z', ['acknowledgedOther']], [$case['ended'], $this->left()], 'ended and refunded, and still open for the acknowledgement');

        $this->act('acknowledged', ['by' => 'paddle', 'date' => '2026-11-14', 'time' => '09:00', 'channel' => 'email', 'states' => '2026-11-10']);
        self::assertSame('settled', $this->case()['standing']);

        $this->paid('dec', '2026-12-01', '2027-01-01', origin: 'subscription_recurring');
        $this->signIn($this->ana);
        self::assertSame(['refundNone'], $this->left());
        self::assertSame(3000, $this->case()['left'][0]['params']['still']);
        self::assertSame(['agent', 'Ana Lima'], $this->audited('organisation.cancellation_acknowledged'));
        self::assertNotContains('POST /adjustments', $this->asked, 'recording asks Paddle for nothing');
    }

    #[Test]
    public function theSameMessageIsOneCaseWhicheverPaymentAndAgentRecordsIt(): void
    {
        $this->paid('dec', '2026-12-01', '2027-01-01', origin: 'subscription_recurring');
        $this->signIn($this->ana);
        $this->record();
        $this->signIn($this->ada);
        self::assertSame('already', $this->record()[0]['code']);
        self::assertSame(['already'], Vec\map($this->record($this->form('dec')), static fn (array $told): mixed => $told['code']), 'the later charge is on the case');
        self::assertCount(1, $this->read()['cases']);

        $different = [...$this->form('dec'), 'keptAt' => 'Ticket 9', 'date' => '2026-11-12', 'gotDate' => '2026-11-12'];
        $this->record($different, 422);
        self::assertSame(['belongs'], $this->refused());
        $this->record([...$different, 'belongs' => 'unsure'], 422);
        self::assertSame(['belongs'], $this->refused());
        $this->record([...$different, 'belongs' => 'separate', 'separate' => 'Ticket 10'], 422);
        self::assertSame(['belongs'], $this->refused(), 'a monthly renewal has no window of its own');
        self::assertCount(1, $this->case()['messages']);

        self::assertSame('added', $this->record([...$different, 'belongs' => self::text($this->case()['id'])])[0]['code']);
        self::assertCount(2, $this->case()['messages']);
        self::assertSame('2026-11-10', $this->case()['effective'], 'a repeat changes no first sending time');
    }

    #[Test]
    public function aPaddleCaseWithNoSendingDateSettlesAndStaysVisiblyUndated(): void
    {
        $this->record([...$this->form('nov'), 'origin' => 'paddle', 'known' => 'no', 'date' => '', 'time' => '', 'zone' => '']);
        $this->act('acknowledged', ['by' => 'paddle', 'date' => '2026-11-14', 'time' => '09:00', 'channel' => 'page', 'states' => '2026-11-10']);
        $this->ended('2026-11-13T08:00:00Z');
        $this->adjusted('adj_01jet9m2p4r6t8v1x3z5b7d9f2', 'nov', 3000);
        $this->signIn($this->ana);
        $case = $this->case();
        self::assertSame(['settled', null, null], [$case['standing'], $case['effective'], $case['due']['on']]);
        self::assertContains('sent', $case['acts'], 'evidence can still be added');

        self::assertSame(['sentRecorded', 'openAgain'], Vec\map($this->act('sent', [...self::SENT, 'date' => '2026-11-09', 'proof' => 'Ticket 20']), static fn (array $told): mixed => $told['code']));
        self::assertSame(['acknowledgedOther'], $this->left());
    }

    #[Test]
    public function anEarlierInstructionMovesTheCaseToItsPurchase(): void
    {
        $this->paid('dec', '2026-12-01', '2027-01-01', origin: 'subscription_recurring');
        $this->signIn($this->ana);
        $this->record([...$this->form('dec'), 'date' => '2026-12-05', 'gotDate' => '2026-12-05']);
        $id = self::text($this->case()['id']);
        $earlier = [...$this->form('nov'), 'keptAt' => 'Ticket 2', 'belongs' => $id];

        $this->client->jsonRequest('POST', $this->path('/question'), ['form' => $earlier]);
        self::assertSame(['moves'], Vec\map($this->body()['question']['choices'], static fn (array $choice): mixed => $choice['how']));
        $this->record($earlier, 422);
        self::assertSame(['link'], $this->refused(), 'no link between the messages, nothing moves');
        self::assertSame('SOI-dec', $this->case()['number']);

        self::assertSame('moved', $this->record([...$earlier, 'link' => 'Ticket 3'])[0]['code']);
        $case = $this->case();
        self::assertSame([$id, 'SOI-nov', '2026-11-10', 2], [$case['id'], $case['number'], $case['effective'], Iter\count(self::rows($case['messages']))]);
        self::assertSame(['SOI-dec', 'Ticket 3', 'Ana Lima'], [$case['purchaseBefore'][0]['number'], $case['purchaseBefore'][0]['evidence'], $case['purchaseBefore'][0]['by']]);
        self::assertSame(['SOI-dec'], Vec\map($case['later'], static fn (array $charge): mixed => $charge['number']));
    }

    #[Test]
    public function aMessageOnTheWrongPurchaseJoinsTheRightCaseAndLeavesItsRecordMoved(): void
    {
        $this->paid('old', '2026-10-01', '2026-11-01');
        $this->signIn($this->ana);
        $this->record([...$this->form('old'), 'date' => '2026-10-05', 'gotDate' => '2026-10-05', 'keptAt' => 'Ticket 0']);
        $into = $this->case()['id'];
        $this->record([...$this->form('nov'), 'belongs' => 'separate', 'separate' => 'Ticket 50']);
        $first = $this->caseOf('SOI-nov')['id'];
        $this->act('close', ['what' => 'mistake', 'reason' => 'Filed twice', 'keptAt' => 'Ticket 51'], $first);

        $this->act('purchase', ['purchase' => $this->invoiceId('old'), 'why' => 'It names October'], $first, 422);
        self::assertSame(['proof'], $this->refused());
        self::assertSame('closed', $this->caseOf('SOI-nov')['standing']);

        $this->act('close', ['what' => 'mistake', 'reason' => 'Wrong', 'keptAt' => 'Ticket 52'], $into);
        $correct = ['purchase' => $this->invoiceId('old'), 'why' => 'It names October', 'proof' => 'Ticket 53'];
        $this->act('purchase', $correct, $first, 422);
        self::assertSame(['purchase'], $this->refused(), 'the destination is closed');
        $this->act('reopen', ['why' => 'It was real', 'keptAt' => 'Ticket 54'], $into);

        self::assertSame('purchaseJoined', $this->act('purchase', $correct, $first)[0]['code']);
        $moved = $this->caseOf('SOI-nov');
        self::assertSame(['moved', 'SOI-old', []], [$moved['standing'], $moved['movedTo'], $moved['left']]);
        self::assertSame(['moved', 'mistake'], Vec\map($moved['closures'], static fn (array $closure): mixed => $closure['what']));
        self::assertCount(2, $this->caseOf('SOI-old')['messages']);

        foreach (['nov', 'old'] as $payment) {
            self::assertStringStartsWith('already', (string) $this->record($this->form($payment))[0]['code']);
        }

        self::assertCount(2, $this->read()['cases']);
        self::assertNotContains('POST /adjustments', $this->asked);
    }

    #[Test]
    public function aRefundPaddleMadeDirectlyIsMatchedToASettledCaseWhichStaysSettled(): void
    {
        $this->record();
        $this->act('handoff', ['how' => 'passed', 'date' => '2026-11-10', 'time' => '13:00']);
        $this->act('acknowledged', ['by' => 'paddle', 'date' => '2026-11-12', 'time' => '09:00', 'channel' => 'email', 'states' => '2026-11-10']);
        $this->ended();
        $this->adjusted('adj_01jevc4e6g8j1m3p5r7t9v2x4z', 'nov', 3000);
        $this->signIn($this->ana);
        $case = $this->case();
        self::assertSame('settled', $case['standing'], Json\encode($case['left']));
        self::assertContains('match', $case['acts']);
        self::assertCount(1, $case['refund']['unmatched']);

        $this->asked = [];
        self::assertSame('matched', $this->act('match', ['which' => (string) $case['matching']['listed'][0]['key']])[0]['code']);

        $case = $this->case();
        self::assertSame('settled', $case['standing']);
        self::assertNotContains('match', $case['acts']);
        self::assertSame([], $case['refund']['unmatched']);
        self::assertStringContainsString('adj_01jevc4e6g8j1m3p5r7t9v2x4z', Json\encode($case['refund']));
        self::assertSame([], $this->asked);
    }

    /** @param 'ended'|'declined'|'refunded' $act */
    #[Test]
    #[DataProvider('whatPaddleDoes')]
    public function aMistakeClosureOpensAgainWhenPaddleActs(string $act, string $why): void
    {
        $this->record();
        $this->act('handoff', ['how' => 'passed', 'date' => '2026-11-10', 'time' => '13:00']);
        $this->adjusted('adj_01jevc4e6g8j1m3p5r7t9v2x4z', 'nov', 500);
        $this->signIn($this->ana);
        self::assertSame(500, $this->case()['closing']['unmatched'][0]['cents'], 'an unrelated refund is named and stops nothing');
        $this->act('close', ['what' => 'mistake', 'reason' => 'Nobody asked'], status: 422);
        self::assertSame(['keptAt'], $this->refused());
        $this->act('close', ['what' => 'mistake', 'reason' => 'Nobody asked', 'keptAt' => 'Ticket 8']);
        self::assertSame('closed', $this->case()['standing']);

        self::mockTime(new DateTimeImmutable('2026-12-21T10:00:00Z'));

        if ('ended' === $act) {
            $this->ended('2026-12-21T09:00:00Z');
            $this->signIn($this->ana);
        } elseif ('refunded' === $act) {
            self::assertSame(['matched', 'openAgain'], Vec\map($this->act('match', ['which' => (string) $this->case()['matching']['listed'][0]['key']]), static fn (array $told): mixed => $told['code']));
        } else {
            $this->act('match', ['which' => 'other', 'outcome' => 'declined', 'payment' => $this->invoiceId('nov'), 'adjustment' => 'adj_01jev3q5s7u9w2y4a6c8e1g3j5', 'amount' => '25']);
        }

        $case = $this->case();
        self::assertSame(['open', 'mistake', $why], [$case['standing'], $case['closures'][0]['what'], $case['closures'][0]['reopened']['why']['code']]);
        self::assertSame(['ended' === $act ? 'system' : 'agent', 'ended' === $act ? 'Paddle' : 'Ana Lima'], $this->audited('organisation.cancellation_reopened'));
        $this->act('close', ['what' => 'mistake', 'reason' => 'Nobody asked', 'keptAt' => 'Ticket 8'], status: 422);
        self::assertSame(['what'], $this->refused());
        self::assertNotContains('POST /adjustments', $this->asked);
    }

    /** @return iterable<string, array{string, string}> */
    public static function whatPaddleDoes(): iterable
    {
        yield 'ends the plan' => ['ended', 'paddleEnded'];
        yield 'declines a refund' => ['declined', 'paddleDeclined'];
        yield 'refunds part' => ['refunded', 'paddleRefunded'];
    }

    /** @param list<string> $order */
    #[Test]
    #[DataProvider('endOrders')]
    public function aMoveToFreeAlreadyScheduledIsNoAnswerToTheRequestWhicheverWebhookComesFirst(array $order): void
    {
        $at = '2026-12-01T09:00:00Z';
        $data = ['id' => 'sub_1', 'custom_data' => ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'plan' => 'enterprise']];
        $this->deliver('subscription.updated', '2026-11-05T09:00:00Z', [...$data, 'status' => 'active', 'current_billing_period' => ['starts_at' => '2026-11-01T09:00:00Z', 'ends_at' => $at], 'scheduled_change' => ['action' => 'cancel', 'effective_at' => $at]]);
        $this->signIn($this->ana);
        $this->record();
        $this->act('handoff', ['how' => 'passed', 'date' => '2026-11-10', 'time' => '13:00']);
        $mistake = ['what' => 'mistake', 'reason' => 'Nobody asked', 'keptAt' => 'Ticket 8'];
        $this->act('close', $mistake);

        foreach ($order as $type) {
            $this->deliver($type, $at, [...$data, 'status' => 'canceled', 'canceled_at' => $at, 'current_billing_period' => null, 'scheduled_change' => null]);
        }

        $this->signIn($this->ana);
        self::assertSame(['closed', $at], [$this->case()['standing'], $this->case()['ended']]);
        $this->act('reopen', ['why' => 'The buyer called', 'keptAt' => 'Ticket 9']);
        $this->act('close', $mistake);
    }

    /** @return iterable<string, array{list<string>}> */
    public static function endOrders(): iterable
    {
        yield 'canceled first' => [['subscription.canceled', 'subscription.updated']];
        yield 'updated first' => [['subscription.updated', 'subscription.canceled']];
    }

    #[Test]
    public function aRefundFollowsItsMessageToTheRightCase(): void
    {
        $this->paid('old', '2026-10-01', '2026-11-01');
        $this->signIn($this->ana);
        $this->record([...$this->form('old'), 'date' => '2026-10-05', 'gotDate' => '2026-10-05', 'keptAt' => 'Ticket 0']);
        $this->record([...$this->form('nov'), 'belongs' => 'separate', 'separate' => 'Ticket 50']);
        $first = self::text($this->caseOf('SOI-nov')['id']);
        $this->act('match', ['which' => 'other', 'outcome' => 'declined', 'payment' => $this->invoiceId('nov'), 'adjustment' => 'adj_01jev3q5s7u9w2y4a6c8e1g3j5', 'amount' => '30'], $first);
        $this->act('purchase', ['purchase' => $this->invoiceId('old'), 'why' => 'It names October', 'proof' => 'Ticket 53'], $first);

        self::assertContains('refundDeclined', Vec\map(self::rows($this->caseOf('SOI-old')['left']), static fn (array $reason): mixed => $reason['code']));
    }

    #[Test]
    public function aLateRefusalOpensAgainWhenItsNoticeIsWithdrawnOrItsTimeCorrected(): void
    {
        $this->notice(['kind' => 'on_time', 'source' => 'Ticket 1', 'dated' => '2026-11-02']);
        $this->record([...$this->form('nov'), 'date' => '2026-11-20', 'gotDate' => '2026-11-20']);
        $late = ['what' => 'late', 'lastDay' => '2026-11-15', 'reason' => 'After the last day', 'keptAt' => 'Ticket 5'];
        $this->act('close', $late);
        self::assertSame('closed', $this->case()['standing']);

        self::assertSame(['sentCorrected', 'openAgain'], Vec\map($this->act('sent', [...self::SENT, 'proof' => 'Ticket 6', 'why' => 'Misread']), static fn (array $told): mixed => $told['code']));
        self::assertSame('2026-11-20', $this->case()['messages'][0]['sentBefore'][0]['sent']['date']);
        $this->act('sent', [...self::SENT, 'date' => '2026-11-20', 'proof' => 'Ticket 7', 'why' => 'Read again']);
        $this->act('close', $late);

        $first = self::text(self::rows($this->noticeOf('nov')['entries'])[0]['id'] ?? null);
        $this->notice(['kind' => 'not_proven', 'source' => 'Ticket 2', 'dated' => '2026-12-01', 'corrects' => $first], 422);
        self::assertSame(['wrong'], $this->refused());
        $this->notice(['kind' => 'not_proven', 'source' => 'Ticket 2', 'dated' => '2026-12-01', 'corrects' => $first, 'wrong' => 'Another buyer’s']);
        $case = $this->case();
        self::assertSame(['open', 'inTime.sameDay', 'Ana Lima'], [$case['standing'], $case['closures'][0]['reopened']['why']['code'], $case['closures'][0]['reopened']['by']]);
        self::assertSame([false, true], Vec\map($this->noticeOf('nov')['entries'], static fn (array $entry): mixed => $entry['superseded']));
        self::assertSame('longest', $case['notice']['code']);
    }

    #[Test]
    public function aRefundIsAskedForTheCaseAndItsOutcomeShowsThere(): void
    {
        $this->record();
        $id = $this->case()['id'];
        self::assertSame($id, $this->invoice('nov')['cancellationId']);
        $refund = ['how' => 'part', 'amount' => '20', 'reason' => 'Ticket 1'];
        $path = '/api/support/organisations/' . $this->organisation->getId()->toRfc4122() . '/billing/invoices/' . $this->invoiceId('nov') . '/refunds';
        $this->client->jsonRequest('POST', $path, $refund);
        self::assertResponseStatusCodeSame(422);
        self::assertSame(['what'], $this->refused());
        $this->client->jsonRequest('POST', $path, [...$refund, 'cancellationId' => $id]);
        self::assertResponseStatusCodeSame(200);
        self::assertContains('refundRequested', $this->left());
        $this->act('close', ['what' => 'mistake', 'reason' => 'x', 'keptAt' => 'y'], status: 422);
        self::assertSame(['what'], $this->refused(), 'a refund for the case is under way');

        $this->adjusted('adj_1', 'nov', 2000, status: 'rejected');
        $this->signIn($this->ana);
        self::assertContains('refundDeclined', $this->left());

        $this->act('match', ['which' => 'other', 'outcome' => 'refunded', 'payment' => $this->invoiceId('nov'), 'adjustment' => 'adj_01jev3q5s7u9w2y4a6c8e1g3j5', 'amount' => '30'], status: 200);
        $case = $this->case();
        self::assertSame([3000, false], [$case['refund']['refunded'], $case['refund']['isLeft']]);
        $this->adjusted('adj_01jev3q5s7u9w2y4a6c8e1g3j5', 'nov', 3000);
        self::assertSame(2, Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT (SELECT count(*) FROM payment_adjustments) + (SELECT count(*) FROM payment_refunds)')), 'the webhook that follows is the same refund');
    }

    #[Test]
    public function aRefusalWritesItsDaysForTheBrowsersRegionAndItsAmountForTheLanguage(): void
    {
        $this->record();
        $this->client->setServerParameter('HTTP_ACCEPT_LANGUAGE', 'pt-PT,pt;q=0.9');

        $this->act('kept', ['amount' => '9999', 'evidence' => 'Ticket 1'], status: 422);
        self::assertStringContainsString("30,00\u{a0}£", $this->refusal('amount'));

        $this->notice(['kind' => 'late', 'on' => '2026-10-01', 'source' => 'Ticket 1', 'dated' => '2026-10-01'], status: 422);
        self::assertStringContainsString('(1/11/2026)', $this->refusal('on'));

        $this->act('sent', [...self::SENT, 'date' => '2026-11-12', 'proof' => 'Ticket 1', 'why' => 'Misread'], status: 422);
        self::assertStringContainsString('10/11/2026, 11:30 UTC', $this->refusal('date'));
    }

    #[Test]
    public function theRecordsGoWithTheOrganisationAndItsLogShowsNoEvidence(): void
    {
        $this->notice(['kind' => 'on_time', 'source' => 'Ticket secret', 'dated' => '2026-11-02']);
        $this->record();
        $this->signIn($this->ownerOf());
        $this->client->request('GET', '/api/organisations/' . $this->organisation->getId()->toRfc4122() . '/audit-log');
        self::assertStringNotContainsString('Ticket', (string) $this->client->getResponse()->getContent());

        self::em()->getConnection()->executeStatement('DELETE FROM organisations WHERE id = ?', [$this->organisation->getId()->toRfc4122()]);
        self::assertSame(0, Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT (SELECT count(*) FROM support_cancellations) + (SELECT count(*) FROM notice_evidence)')));
    }

    /** @return array<string, string> */
    private function form(string $payment): array
    {
        return ['origin' => 'soirely', 'purchase' => $this->invoiceId($payment), ...self::SENT, 'gotDate' => '2026-11-10', 'gotTime' => '11:30', 'keptAt' => 'Ticket 1'];
    }

    /** @param ?array<string, string> $form
     *  @return list<array<string, mixed>> */
    private function record(?array $form = null, int $status = 200): array
    {
        $this->client->jsonRequest('POST', $this->path(''), ['form' => $form ?? $this->form('nov')]);
        self::assertResponseStatusCodeSame($status, (string) $this->client->getResponse()->getContent());

        return 200 === $status ? $this->body()['told'] : [];
    }

    /** @param array<string, string> $form
     *  @return list<array<string, mixed>> */
    private function act(string $act, array $form, ?string $id = null, int $status = 200): array
    {
        $this->client->jsonRequest('POST', $this->path('/' . ($id ?? (string) $this->case()['id']) . '/' . $act), ['form' => $form]);
        self::assertResponseStatusCodeSame($status, (string) $this->client->getResponse()->getContent());

        return 200 === $status ? $this->body()['told'] : [];
    }

    /** @param array<string, string> $form */
    private function notice(array $form, int $status = 204): void
    {
        $this->client->jsonRequest('POST', '/api/support/organisations/' . $this->organisation->getId()->toRfc4122() . '/billing/invoices/' . $this->invoiceId('nov') . '/notice-evidence', ['form' => $form]);
        self::assertResponseStatusCodeSame($status, (string) $this->client->getResponse()->getContent());
    }

    /** @return array<string, mixed> */
    private function read(): array
    {
        $this->client->request('GET', $this->path(''));
        self::assertResponseIsSuccessful();

        return $this->body();
    }

    /** @return array<string, mixed> the newest */
    private function case(): array
    {
        return self::rows($this->read()['cases'])[0] ?? self::fail('No case.');
    }

    /** @return array<string, mixed> */
    private function caseOf(string $number): array
    {
        return Vec\filter(self::rows($this->read()['cases']), static fn (array $case): bool => $number === $case['number'])[0] ?? self::fail('No case on ' . $number . '.');
    }

    /** @return list<mixed> why the newest case is still open */
    private function left(): array
    {
        return Vec\map($this->case()['left'], static fn (array $reason): mixed => $reason['code']);
    }

    /** @return array<string, mixed> */
    private function invoice(string $payment): array
    {
        $this->client->request('GET', '/api/support/organisations/' . $this->organisation->getId()->toRfc4122() . '/billing/invoices');

        return Vec\filter(self::rows($this->body()['invoices']), static fn (array $invoice): bool => 'SOI-' . $payment === $invoice['number'])[0] ?? self::fail('No invoice.');
    }

    /** @return array<string, mixed> */
    private function noticeOf(string $payment): array
    {
        return $this->invoice($payment)['notice'];
    }

    /** @return list<string> the fields refused */
    private function refused(): array
    {
        return Vec\map($this->body()['violations'], static fn (array $violation): string => (string) $violation['propertyPath']);
    }

    private function refusal(string $field): string
    {
        $refusal = Iter\first(Vec\filter(self::rows($this->body()['violations']), static fn (array $violation): bool => $field === $violation['propertyPath']));

        return self::text($refusal['message'] ?? self::fail('Nothing refused on ' . $field . '.'));
    }

    /** @return array{?string, ?string} */
    private function audited(string $action): array
    {
        $row = self::em()->getConnection()->fetchAssociative('SELECT actor_type, actor_label FROM audit_entries WHERE action = ? ORDER BY occurred_at DESC LIMIT 1', [$action]);

        return false === $row ? [null, null] : [self::text($row['actor_type']), self::text($row['actor_label'])];
    }

    private function invoiceId(string $payment): string
    {
        return Type\string()->coerce(self::em()->getConnection()->fetchOne('SELECT id FROM invoices WHERE provider_ref = ?', ['txn_' . $payment]));
    }

    private function paid(string $id, string $from, string $to, string $origin = 'web'): void
    {
        $at = $from . 'T09:00:00Z';
        $this->transactions['txn_' . $id] = [
            'id' => 'txn_' . $id, 'status' => 'completed', 'invoice_number' => 'SOI-' . $id, 'billed_at' => $at, 'updated_at' => $at, 'currency_code' => 'GBP',
            'subscription_id' => 'sub_1', 'origin' => $origin, 'billing_period' => ['starts_at' => $at, 'ends_at' => $to . 'T09:00:00Z'],
            'custom_data' => ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'plan' => 'solo'],
            'payments' => [['status' => 'captured', 'amount' => '3000', 'captured_at' => $at]],
            'items' => [['price' => ['description' => 'solo month', 'billing_cycle' => ['interval' => 'month'], 'custom_data' => ['plan' => 'solo']]]],
            'details' => ['totals' => ['grand_total' => '3000'], 'line_items' => [['id' => 'txnitm_' . $id, 'totals' => ['total' => '3000'], 'product' => ['name' => 'Solo']]], 'adjusted_totals' => null],
        ];
        $this->deliver('transaction.updated', $at, $this->transactions['txn_' . $id]);
    }

    private function adjusted(string $ref, string $id, int $amount, string $status = 'approved'): void
    {
        if ('approved' === $status) {
            $details = Type\dict(Type\string(), Type\mixed())->coerce($this->transactions['txn_' . $id]['details'] ?? []);
            $this->transactions['txn_' . $id]['details'] = [...$details, 'adjusted_totals' => ['grand_total' => (string) (3000 - $amount)]];
            $this->transactions['txn_' . $id]['updated_at'] = '2026-12-20T11:00:00Z';
        }

        $this->deliver('adjustment.updated', '2026-12-20T09:30:00Z', ['id' => $ref, 'action' => 'refund', 'status' => $status, 'transaction_id' => 'txn_' . $id, 'totals' => ['total' => (string) $amount]]);
    }

    private function ended(string $at = '2026-12-19T08:00:00Z'): void
    {
        $this->deliver('subscription.canceled', $at, ['id' => 'sub_1', 'status' => 'canceled', 'canceled_at' => $at, 'current_billing_period' => null, 'custom_data' => ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'plan' => 'enterprise']]);
    }

    /** @param array<string, mixed> $data */
    private function deliver(string $type, string $occurredAt, array $data): void
    {
        $body = Json\encode(['event_id' => 'evt_' . ++$this->events, 'event_type' => $type, 'occurred_at' => $occurredAt, 'data' => $data]);
        $at = Clock::get()->now()->getTimestamp();
        $this->client->request('POST', '/api/webhooks/paddle', server: ['HTTP_PADDLE_SIGNATURE' => 'ts=' . $at . ';h1=' . \hash_hmac('sha256', $at . ':' . $body, self::SECRET)], content: $body);
        self::assertResponseStatusCodeSame(200, (string) $this->client->getResponse()->getContent());
        self::em()->clear();
    }

    /** @param array<string, mixed> $options */
    private function paddle(string $method, string $url, array $options): MockResponse
    {
        $path = Str\strip_prefix($url, 'https://paddle.test');
        $this->asked[] = $method . ' ' . $path;
        $data = 'POST /adjustments' === $method . ' ' . $path
            ? ['id' => 'adj_1', 'status' => 'pending_approval']
            : $this->transactions[Str\before(Str\strip_prefix($path, '/transactions/'), '?') ?? Str\strip_prefix($path, '/transactions/')] ?? [];

        return new MockResponse(Json\encode(['data' => $data]), ['http_code' => 200]);
    }

    private function ownerOf(): User
    {
        return Type\instance_of(User::class)->coerce(self::em()->getRepository(User::class)->findOneBy(['name' => 'Funmi Adeyemi']));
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

    /** @return list<array<string, mixed>> */
    private static function rows(mixed $rows): array
    {
        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($rows);
    }

    private static function text(mixed $value): string
    {
        return Type\string()->coerce($value);
    }

    private function path(string $rest): string
    {
        return '/api/support/organisations/' . $this->organisation->getId()->toRfc4122() . '/billing/cancellations' . $rest;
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
