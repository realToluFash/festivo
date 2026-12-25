<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Refund\Command\SettleRefundsCommand;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\Mail\UserMailer;
use App\Domain\User\UserRegistrar;
use App\Entity\Organisation;
use App\Entity\SupportGrant;
use App\Entity\User;
use App\Enum\SupportPermission;
use App\Integrations\Paddle\PaddleApi;
use App\Integrations\Paddle\PaddleInvoices;
use App\Integrations\Paddle\PaddleSubscriptions;
use App\Tests\ApiTestCase;
use App\Tests\Double\Billing\ScriptedEuroRates;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\Persistence\ManagerRegistry;
use Error;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Monolog\Handler\TestHandler;
use Monolog\Level;
use Monolog\Logger;
use Monolog\LogRecord;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use SensitiveParameter;
use Symfony\Component\Clock\Clock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\BufferedOutput;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Mime\Email;
use Symfony\Contracts\Translation\TranslatorInterface;

final class SupportRefundsTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';
    /** @mago-expect lint:no-literal-password */
    private const string SECRET = 'test-paddle-webhook-secret';
    private const string REFUSAL = 'This transaction has a chargeback in progress and cannot be refunded.';

    private User $ana;
    private User $ada;
    private Organisation $organisation;

    /** @var array<string, list<MockResponse>> Paddle's next answers to `METHOD /path`, ahead of the defaults below */
    private array $answers = [];

    /** @var list<array{string, mixed}> each `METHOD /path` Paddle was asked, with its body */
    private array $asked = [];

    /** @var array<string, array<string, mixed>> each transaction as Paddle holds it */
    private array $transactions = [];

    private int $adjustments = 0;

    /** @var list<array<string, mixed>> each refund Paddle holds, as its list of adjustments gives it */
    private array $held = [];

    /** How Paddle's answer to the next refund it makes is lost after it made it: a 500, or the API stopping (sc-166197) */
    private ?string $losing = null;

    /** Paddle's status for a refund it makes while its answer is lost */
    private string $heldAs = 'approved';

    private bool $unreachable = false;

    /** @var list<bool> whether each payment was held by the run while Paddle's refunds of it were read */
    private array $heldWhileRead = [];

    private TestHandler $logs;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-12-11T10:00:00Z'));
        self::getContainer()->set(PaddleApi::class, new PaddleApi(
            new MockHttpClient($this->paddle(...)),
            self::em(),
            self::service(PaddleSubscriptions::class),
            self::service(PaddleInvoices::class),
            self::service(ClockInterface::class),
            'https://paddle.test',
            'test-key',
        ));
        $owner = $this->account('owner@ire.events', 'Funmi Adeyemi');
        self::onboard($owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->ana = $this->staff('ana@soirely.test', 'Ana Lima');
        $this->ada = $this->staff('ada@soirely.test', 'Ada Okafor');
        $this->logs = new TestHandler();
        self::serviceById('logger', Logger::class)->pushHandler($this->logs);
    }

    #[Test]
    public function aRefundIsAskedOfPaddleAndRecordedOnlyWhenItsWebhookConfirmsIt(): void
    {
        $this->paid('pack', 4000);
        $this->signIn($this->ana);

        self::assertSame('requested', $this->refund('pack', ['how' => 'full', 'reason' => 'Pack bought by mistake, ticket 4270'])['status']);
        self::assertSame(['action' => 'refund', 'transaction_id' => 'txn_pack', 'reason' => 'Pack bought by mistake, ticket 4270', 'type' => 'full'], $this->adjustmentAsked());

        $payment = $this->payment('pack');
        self::assertSame(['paid', 0, 'requested', 4000], [$payment['status'], $payment['refunded'], $payment['refund']['status'] ?? null, $payment['refund']['amount'] ?? null], 'nothing recorded as refunded until the webhook');
        self::assertSame('paid', $this->customerSees('SOI-pack'), 'the customer\'s invoice is unchanged until then');

        $audit = $this->audit('organisation.refund_requested');
        self::assertSame(['agent', 'Ana Lima', $this->organisation->getId()->toRfc4122()], [$audit['actor_type'], $audit['actor_label'], $audit['organisation_id']]);
        self::assertSame(['refund' => [null, '40.00 USD'], 'invoice' => [null, 'SOI-pack'], 'reason' => [null, 'Pack bought by mistake, ticket 4270'], 'askedBy' => [null, 'Ana Lima']], $audit['changes']);

        $this->settle('adj_1', 'pack', 'approved', adjusted: 0);
        $this->signIn($this->ana);
        $payment = $this->payment('pack');
        self::assertSame(['refunded', 4000, null], [$payment['status'], $payment['refunded'], $payment['refund']]);
        self::assertSame('refunded', $this->customerSees('SOI-pack'));

        $this->refund('pack', ['how' => 'full', 'reason' => 'Again'], 409);
    }

    #[Test]
    public function aPartialRefundNamesItsAmountAndLeavesTheRestRefundable(): void
    {
        $this->paid('october', 6000);
        $this->signIn($this->ana);

        $refund = $this->refund('october', ['how' => 'part', 'amount' => '25', 'reason' => 'Charged twice on 14 Oct, ticket 4262']);
        self::assertSame(['requested', 2500], [$refund['status'], $refund['amount']]);
        self::assertSame([['item_id' => 'txnitm_october', 'type' => 'partial', 'amount' => '2500']], $this->adjustmentAsked()['items'] ?? null);
        self::assertSame('partial', $this->adjustmentAsked()['type']);

        $this->settle('adj_1', 'october', 'approved', adjusted: 3500);
        $this->signIn($this->ana);
        $payment = $this->payment('october');
        self::assertSame(['paid', 2500, null], [$payment['status'], $payment['refunded'], $payment['refund']]);
        self::assertSame('paid', $this->customerSees('SOI-october'));

        $this->refund('october', ['how' => 'part', 'amount' => '35.01', 'reason' => 'More'], 422);
        self::assertStringContainsString('or less: that is what is left unrefunded.', $this->violations()['amount'] ?? '');
        $rest = $this->refund('october', ['how' => 'full', 'reason' => 'The rest']);
        self::assertSame(['requested', 3500], [$rest['status'], $rest['amount']]);
        self::assertSame('partial', $this->adjustmentAsked()['type'], 'all that is left, not the whole payment');
    }

    #[Test]
    public function eachRefusalIsUnderItsFieldAndNothingIsAskedOfPaddle(): void
    {
        $this->paid('october', 6000);
        $this->signIn($this->ana);

        foreach ([
            [['amount' => '', 'reason' => 'x'], 'amount', 'Enter the amount.'],
            [['amount' => '0', 'reason' => 'x'], 'amount', 'Enter more than 0.'],
            [['amount' => '-5', 'reason' => 'x'], 'amount', 'Enter more than 0.'],
            [['amount' => '2.555', 'reason' => 'x'], 'amount', 'Enter an amount like 49.50.'],
            [['amount' => 'ten', 'reason' => 'x'], 'amount', 'Enter an amount like 49.50.'],
            [['amount' => '60.01', 'reason' => 'x'], 'amount', 'Enter $60 or less: that is what is left unrefunded.'],
            [['amount' => '10', 'reason' => '  '], 'reason', 'Enter the reason.'],
        ] as [$sent, $field, $words]) {
            $this->refund('october', ['how' => 'part', ...$sent], 422);
            self::assertSame($words, $this->violations()[$field] ?? null, $sent['amount']);
        }

        $this->refund('october', ['how' => 'partial', 'amount' => '10', 'reason' => 'x'], 422);
        $this->refund('october', ['how' => 'full', 'reason' => ''], 422);
        self::assertSame(['reason'], Vec\keys($this->violations()));
        self::assertSame([], $this->adjustmentsAsked());
        self::assertSame(0, $this->rows('SELECT COUNT(*) FROM payment_refunds'));
    }

    /** @return iterable<string, array{string, string, string}> */
    public static function balances(): iterable
    {
        yield 'en-GB' => ['en-GB', '£390', '£390.50'];
        yield 'pt-PT' => ['pt-PT', "390\u{A0}£", "390,50\u{A0}£"];
        yield 'pt-BR, numbers follow the language on the page too' => ['pt-BR', "390\u{A0}£", "390,50\u{A0}£"];
        yield 'es-ES' => ['es-ES', "390\u{A0}GBP", "390,50\u{A0}GBP"];
        yield 'fr-FR' => ['fr-FR', "390\u{A0}£GB", "390,50\u{A0}£GB"];
    }

    #[Test]
    #[DataProvider('balances')]
    public function theBalanceInARefusalIsWrittenAsLeftUnrefundedWritesIt(string $browser, string $whole, string $pence): void
    {
        $this->paid('whole', 39_000, 'GBP');
        $this->paid('pence', 39_050, 'GBP');
        $this->signIn($this->ana);
        $this->client->setServerParameter('HTTP_ACCEPT_LANGUAGE', $browser);

        foreach (['whole' => $whole, 'pence' => $pence] as $payment => $left) {
            $this->refund($payment, ['how' => 'part', 'amount' => '400', 'reason' => 'x'], 422);
            self::assertSame(self::service(TranslatorInterface::class)->trans('validation.refund_amount_left', ['remaining' => $left], null, Str\slice($browser, 0, 2)), $this->violations()['amount'] ?? null);
        }
    }

    #[Test]
    public function oneDeclinedByPaddlesWebhookReadsRefundDeclinedAndCanBeRefundedAgain(): void
    {
        $this->paid('october', 6000);
        $this->signIn($this->ana);
        $this->refund('october', ['how' => 'part', 'amount' => '60', 'reason' => 'Charged twice']);

        $this->settle('adj_1', 'october', 'rejected');
        $this->signIn($this->ana);
        $payment = $this->payment('october');
        self::assertSame(['paid', 0, 'rejected', 6000], [$payment['status'], $payment['refunded'], $payment['refund']['status'] ?? null, $payment['refund']['amount'] ?? null]);

        self::assertSame('requested', $this->refund('october', ['how' => 'full', 'reason' => 'Again, after the chargeback closed'])['status']);
        self::assertSame('requested', $this->payment('october')['refund']['status'] ?? null);
    }

    #[Test]
    public function oneRefusedWhenAskedChangesNothingAndIsAuditedOutsideTheOrganisationsLog(): void
    {
        $this->paid('pack', 4000);
        $this->answers['POST /adjustments'][] = self::refused(400, ['type' => 'request_error', 'code' => 'transaction_adjustment_not_allowed', 'detail' => self::REFUSAL]);
        $this->signIn($this->ana);

        $this->refund('pack', ['how' => 'full', 'reason' => 'Pack bought by mistake'], 409);
        self::assertSame(self::REFUSAL, $this->body()['paddle'] ?? null);
        self::assertSame(0, $this->rows('SELECT COUNT(*) FROM payment_refunds'));
        self::assertSame([], $this->organisationLog());
        self::assertSame(['paid', null], [$this->payment('pack')['status'], $this->payment('pack')['refund']]);

        $audit = $this->audit('support.refund_refused');
        self::assertSame(['agent', 'Ana Lima', null], [$audit['actor_type'], $audit['actor_label'], $audit['organisation_id']]);
        self::assertSame(['refund' => [null, '40.00 USD'], 'invoice' => [null, 'SOI-pack'], 'reason' => [null, 'Pack bought by mistake'], 'paddleReason' => [null, self::REFUSAL], 'askedBy' => [null, 'Ana Lima']], $audit['changes']);
    }

    #[Test]
    public function aRefundAboveOneHundredDollarsIsAskedOfPaddleOnlyOnASecondAgentsApproval(): void
    {
        $this->paid('october', 24900);
        $this->paid('november', 10000);
        $this->signIn($this->ana);

        self::assertSame('requested', $this->refund('november', ['how' => 'full', 'reason' => 'Exactly the line'])['status'], 'exactly USD 100 is asked at once');
        $asked = $this->refund('october', ['how' => 'full', 'reason' => 'October billed after they asked to pause, ticket 4255']);
        self::assertSame('awaiting', $asked['status']);
        self::assertCount(1, $this->adjustmentsAsked(), 'nothing asked of Paddle for it');

        $invoices = $this->invoices();
        self::assertSame([['currency' => 'USD', 'amount' => 10000]], $invoices['refundAtOnceUpTo']);
        self::assertSame('awaiting', $this->payment('october')['refund']['status'] ?? null);
        $waiting = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($invoices['awaitingRefunds']);
        self::assertSame([$asked['id'], 'SOI-october', 24900, 'USD', null, 'Ana Lima', true], [$waiting[0]['id'], $waiting[0]['number'], $waiting[0]['amount'], $waiting[0]['currency'], $waiting[0]['usdCents'], $waiting[0]['askedBy'], $waiting[0]['mine']]);
        self::assertSame(['ada@soirely.test'], $this->emailedAbout('refundApproval.subject'), 'every other billing agent, not the asker');

        foreach (['approve', 'decline'] as $how) {
            $this->decide($asked['id'], $how, ['reason' => 'Mine'], 403);
        }

        $this->signIn($this->ada);
        self::assertFalse(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->invoices()['awaitingRefunds'])[0]['mine']);
        $this->decide($asked['id'], 'withdraw', [], 403);
        self::assertSame('requested', $this->decide($asked['id'], 'approve', [])['status']);
        self::assertSame(['action' => 'refund', 'transaction_id' => 'txn_october', 'reason' => 'October billed after they asked to pause, ticket 4255', 'type' => 'full'], $this->adjustmentAsked());
        self::assertSame([], $this->invoices()['awaitingRefunds']);

        self::assertSame(['refund' => [null, '249.00 USD'], 'invoice' => [null, 'SOI-october'], 'reason' => [null, 'October billed after they asked to pause, ticket 4255'], 'askedBy' => [null, 'Ana Lima']], $this->audit('organisation.refund_asked')['changes']);
        $approved = $this->audit('organisation.refund_approved');
        self::assertSame(['Ada Okafor', [null, 'Ada Okafor']], [$approved['actor_label'], $approved['changes']['decidedBy'] ?? null]);
        self::assertSame('requested', $this->decide($asked['id'], 'approve', [])['status'], 'approved again by the same agent, it answers as it did (sc-166197)');
        self::assertCount(2, $this->adjustmentsAsked(), 'November\'s, and October\'s once');
        $this->decide($asked['id'], 'decline', ['reason' => 'Too late'], 409);
    }

    #[Test]
    public function aDollarRefundIsAskedAtOnceUpToOneHundredWhenTheEcbCannotBeRead(): void
    {
        $this->paid('november', 10000);
        self::service(ScriptedEuroRates::class)->down = true;
        $this->signIn($this->ana);

        self::assertSame([[['currency' => 'USD', 'amount' => 10000]], 10000], [$this->invoices()['refundAtOnceUpTo'], $this->invoices()['refundApprovalAboveUsd']]);
        self::assertSame('requested', $this->refund('november', ['how' => 'full', 'reason' => 'Exactly the line'])['status']);
    }

    #[Test]
    public function aEuroRefundIsWeighedAtTheEcbRate(): void
    {
        $this->paid('lumen', 20000, 'EUR');
        $this->signIn($this->ana);

        self::assertSame([['currency' => 'EUR', 'amount' => 9223]], $this->invoices()['refundAtOnceUpTo'], 'USD 100 at 1.0842 to the euro');
        self::assertSame('requested', $this->refund('lumen', ['how' => 'part', 'amount' => '92.23', 'reason' => 'Up to the line'])['status']);
        $this->settle('adj_1', 'lumen', 'rejected');
        $this->signIn($this->ana);
        self::assertSame('awaiting', $this->refund('lumen', ['how' => 'part', 'amount' => '92.24', 'reason' => 'Over the line'])['status']);

        $waiting = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->invoices()['awaitingRefunds']);
        self::assertSame([10001, '2026-12-11'], [$waiting[0]['usdCents'], $waiting[0]['rateDay']]);
    }

    #[Test]
    public function aPoundRefundThatReadsUsd100IsAskedAtOnceAndTheNextPennyWaits(): void
    {
        $this->paid('harbour', 20000, 'GBP');
        $this->signIn($this->ana);

        self::assertSame([['currency' => 'GBP', 'amount' => 7721]], $this->invoices()['refundAtOnceUpTo']);
        self::assertSame('requested', $this->refund('harbour', ['how' => 'part', 'amount' => '77.21', 'reason' => 'USD 100.0013, which reads USD 100.00'])['status']);
        $this->settle('adj_1', 'harbour', 'rejected');
        $this->signIn($this->ana);
        self::assertSame('awaiting', $this->refund('harbour', ['how' => 'part', 'amount' => '77.22', 'reason' => 'Over the line'])['status']);

        $waiting = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->invoices()['awaitingRefunds']);
        self::assertSame(10001, $waiting[0]['usdCents']);
    }

    #[Test]
    public function aEuroRefundThatReadsUsd100IsAskedAtOnceAndTheNextCentWaits(): void
    {
        self::service(ScriptedEuroRates::class)->usd = 1.0843;
        $this->paid('lumen', 20000, 'EUR');
        $this->signIn($this->ana);

        self::assertSame([['currency' => 'EUR', 'amount' => 9223]], $this->invoices()['refundAtOnceUpTo'], 'USD 100.0049, which reads USD 100.00');
        self::assertSame('requested', $this->refund('lumen', ['how' => 'part', 'amount' => '92.23', 'reason' => 'Up to the line'])['status']);
        $this->settle('adj_1', 'lumen', 'rejected');
        $this->signIn($this->ana);
        self::assertSame('awaiting', $this->refund('lumen', ['how' => 'part', 'amount' => '92.24', 'reason' => 'Over the line'])['status']);

        $waiting = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->invoices()['awaitingRefunds']);
        self::assertSame(10002, $waiting[0]['usdCents']);
    }

    #[Test]
    public function anApprovalPaddleRefusesLeavesTheRequestAwaitingApproval(): void
    {
        $this->paid('october', 24900);
        $this->signIn($this->ana);
        $id = $this->refund('october', ['how' => 'full', 'reason' => 'October billed after the pause'])['id'];
        $refusal = 'The refund amount exceeds the amount available to refund on this transaction.';
        $this->answers['POST /adjustments'][] = self::refused(400, ['type' => 'request_error', 'code' => 'transaction_adjustment_not_allowed', 'detail' => $refusal]);

        $this->signIn($this->ada);
        $this->decide($id, 'approve', [], 409);
        self::assertSame($refusal, $this->body()['paddle'] ?? null);
        self::assertSame('awaiting', $this->payment('october')['refund']['status'] ?? null);
        self::assertCount(1, $this->invoices()['awaitingRefunds']);
        self::assertSame([], $this->organisationLog('organisation.refund_approved'));
        $audit = $this->audit('support.refund_refused');
        self::assertSame(['Ada Okafor', null, [null, $refusal], [null, 'Ana Lima'], [null, 'Ada Okafor']], [$audit['actor_label'], $audit['organisation_id'], $audit['changes']['paddleReason'] ?? null, $audit['changes']['askedBy'] ?? null, $audit['changes']['decidedBy'] ?? null]);

        self::assertSame('requested', $this->decide($id, 'approve', [])['status'], 'Approve asks Paddle again');
    }

    #[Test]
    public function aSecondRefundOfAPaymentWithOneInFlightIsRefusedAndNothingIsSaved(): void
    {
        $this->paid('october', 24900);
        $this->signIn($this->ana);
        $id = $this->refund('october', ['how' => 'full', 'reason' => 'October billed after the pause'])['id'];

        $this->signIn($this->ada);
        $this->refund('october', ['how' => 'part', 'amount' => '60', 'reason' => 'Charged twice'], 409);
        self::assertSame('in_flight', $this->body()['refund'] ?? null);
        self::assertSame(1, $this->rows('SELECT COUNT(*) FROM payment_refunds'));
        self::assertSame([], $this->adjustmentsAsked());

        $this->decide($id, 'decline', ['reason' => ' '], 422);
        self::assertSame('declined', $this->decide($id, 'decline', ['reason' => 'They paused after October was billed'])['status']);
        self::assertSame([null, 'They paused after October was billed'], $this->audit('organisation.refund_declined')['changes']['declinedBecause'] ?? null);
        self::assertNull($this->payment('october')['refund'], 'declined, the payment can be refunded again');
        self::assertSame('requested', $this->refund('october', ['how' => 'part', 'amount' => '60', 'reason' => 'Charged twice'])['status']);

        $this->signIn($this->ana);
        $second = $this->refund('october', ['how' => 'part', 'amount' => '1', 'reason' => 'Another'], 409);
        self::assertSame([], $second);
    }

    #[Test]
    public function theAskerWithdrawsTheirOwnRequestAndPaddleIsNeverAsked(): void
    {
        $this->paid('october', 24900);
        $this->signIn($this->ana);
        $id = $this->refund('october', ['how' => 'full', 'reason' => 'Asked in error'])['id'];

        self::assertSame('withdrawn', $this->decide($id, 'withdraw', [])['status']);
        self::assertSame([], $this->adjustmentsAsked());
        self::assertSame('Ana Lima', $this->audit('organisation.refund_withdrawn')['actor_label']);
        self::assertNull($this->payment('october')['refund']);
    }

    #[Test]
    public function aRefundPaddleMadeThoughItsAnswerWasLostIsSettledFromPaddle(): void
    {
        $this->paid('october', 24900);
        $this->signIn($this->ana);
        $this->losing = 'error';

        $refund = $this->refund('october', ['how' => 'part', 'amount' => '60', 'reason' => 'Charged twice, ticket 4262']);
        self::assertSame(['requested', 6000, true], [$refund['status'], $refund['amount'], $refund['unheard']]);
        self::assertSame(['paid', 0, 'requested', 6000], $this->shown('october'), 'the refund is kept, so Refund… is not offered');
        self::assertSame(['organisation.refund_requested'], $this->organisationLog(), 'its line is written when it is kept');

        $this->refund('october', ['how' => 'part', 'amount' => '60', 'reason' => 'Asked again'], 409);
        self::assertSame('in_flight', $this->body()['refund'] ?? null);
        self::assertCount(1, $this->adjustmentsAsked(), 'Paddle is asked once');

        self::assertSame(0, $this->settleRuns('2026-12-11T10:04:59Z'), 'left alone in its first 5 minutes');
        self::assertSame(['paid', 0, 'requested', 6000], $this->shown('october'));

        self::assertSame(1, $this->settleRuns('2026-12-11T10:05:00Z'));
        self::assertSame(['paid', 6000, null, null], $this->shown('october'), 'Partly refunded · $60');
        self::assertSame(['refunded', 'adj_1'], $this->stored());
        self::assertSame(0, $this->settleRuns('2026-12-11T10:10:00Z'), 'settled once');
        self::assertSame(['organisation.refund_requested'], $this->organisationLog());
    }

    #[Test]
    public function paddleIsReadWhileThePaymentIsHeldSoAWebhookArrivingMeanwhileWaitsForTheSave(): void
    {
        $this->paid('october', 24900);
        $this->signIn($this->ana);
        $this->losing = 'error';
        $this->heldAs = 'pending_approval';
        $this->refund('october', ['how' => 'part', 'amount' => '60', 'reason' => 'Charged twice']);

        self::assertSame(1, $this->settleRuns('2026-12-11T10:06:00Z'));
        self::assertSame([true], $this->heldWhileRead, 'Paddle\'s webhook could not have settled it between the read and the save');
        self::assertSame(['requested', 'adj_1'], $this->stored());

        $this->settle('adj_1', 'october', 'approved', adjusted: 18900);
        self::assertSame(['refunded', 'adj_1'], $this->stored(), 'the webhook that waited finds it');
    }

    #[Test]
    public function oneStillAwaitingPaddlesApprovalIsSettledByItsWebhook(): void
    {
        $this->paid('october', 24900);
        $this->signIn($this->ana);
        $this->losing = 'error';
        $this->heldAs = 'pending_approval';
        $this->refund('october', ['how' => 'full', 'reason' => 'Paused, ticket 4255']);
        $this->signIn($this->ada);
        $this->decide($this->awaitingId(), 'approve', []);

        self::assertSame(1, $this->settleRuns('2026-12-11T10:06:00Z'));
        self::assertSame(['requested', 'adj_1'], $this->stored(), 'Refund requested until Paddle approves it');

        $this->settle('adj_1', 'october', 'approved', adjusted: 0);
        $this->signIn($this->ana);
        self::assertSame(['refunded', 24900, null, null], $this->shown('october'));
    }

    #[Test]
    public function aRefundPaddleRejectedWhileItsAnswerWasLostEndsAsRefundDeclinedAndCanBeAskedAgain(): void
    {
        $this->paid('october', 24900);
        $this->signIn($this->ana);
        $this->losing = 'error';
        $this->heldAs = 'rejected';
        $this->refund('october', ['how' => 'part', 'amount' => '60', 'reason' => 'Charged twice']);

        self::assertSame(1, $this->settleRuns('2026-12-11T10:06:00Z'));
        self::assertSame(['paid', 0, 'rejected', 6000], $this->shown('october'), 'Refund declined · $60');
        self::assertSame(['rejected', 'adj_1'], $this->stored());

        $this->losing = null;
        self::assertSame('requested', $this->refund('october', ['how' => 'part', 'amount' => '60', 'reason' => 'Asked again'])['status'], 'refundable again');
    }

    #[Test]
    public function oneRefundThatFailsToSaveLeavesTheRunToSettleTheRest(): void
    {
        $this->paid('pack', 4000);
        $this->paid('october', 24900);
        $this->signIn($this->ana);
        $this->losing = 'error';
        $this->refund('pack', ['how' => 'full', 'reason' => 'Pack bought by mistake']);
        self::mockTime(new DateTimeImmutable('2026-12-11T10:00:01Z'));
        $this->refund('october', ['how' => 'part', 'amount' => '60', 'reason' => 'Charged twice']);
        $this->held[0]['id'] = Str\repeat('a', 256);

        self::assertSame(1, $this->settleRuns('2026-12-11T10:06:00Z'), 'the pack\'s refund cannot be kept, and October\'s still is');
        self::assertSame(['refunded', 'adj_2'], $this->stored());
        self::assertSame(['paid', 0, 'requested', 4000], $this->shown('pack'), 'the next run tries the pack again');
    }

    #[Test]
    public function aRefundPaddleNeverMadeEndsAsRefundNotMadeAndCanBeAskedAgain(): void
    {
        $this->paid('october', 24900);
        $this->signIn($this->ana);
        $this->answers['POST /adjustments'][] = new MockResponse('', ['error' => 'Paddle timed out.']);

        self::assertTrue($this->refund('october', ['how' => 'part', 'amount' => '60', 'reason' => 'Charged twice'])['unheard']);
        self::assertSame(1, $this->settleRuns('2026-12-11T10:06:00Z'));
        self::assertSame(['paid', 0, 'unmade', 6000], $this->shown('october'), 'Refund not made · $60');
        self::assertSame(['unmade', null], $this->stored());
        self::assertTrue(Iter\any($this->logs->getRecords(), static fn (LogRecord $record): bool => Level::Warning === $record->level && 'Billing: Paddle holds no refund of 60.00 USD on invoice SOI-october of Ìrè Events, asked while its answer was lost; it shows Refund not made.' === $record->message));
        self::assertSame(['organisation.refund_requested'], $this->organisationLog(), 'Refund not made adds no line');

        self::assertSame('awaiting', $this->refund('october', ['how' => 'part', 'amount' => '120', 'reason' => 'Asked again'])['status'], 'refundable again, and above USD 100 it waits again');
    }

    #[Test]
    public function aRefundPaddleHoldsOfAnotherAmountIsNotThisOne(): void
    {
        $this->paid('october', 24900);
        $this->signIn($this->ana);
        $this->answers['POST /adjustments'][] = new MockResponse('', ['http_code' => 502]);
        $this->held[] = ['id' => 'adj_dashboard', 'action' => 'refund', 'transaction_id' => 'txn_october', 'status' => 'approved', 'created_at' => '2026-12-11T10:00:30.123456Z', 'totals' => ['total' => '1000']];

        $this->refund('october', ['how' => 'part', 'amount' => '60', 'reason' => 'Charged twice']);
        self::assertSame(1, $this->settleRuns('2026-12-11T10:06:00Z'));
        self::assertSame(['paid', 1000, 'unmade', 6000], $this->shown('october'), 'the other counts in the figures, and this one was not made');
    }

    #[Test]
    public function aRefundMadeBeforeThisOneWasKeptIsNotThisOne(): void
    {
        $this->paid('october', 24900);
        $this->signIn($this->ana);
        $this->answers['POST /adjustments'][] = new MockResponse('', ['http_code' => 500]);
        $this->held[] = ['id' => 'adj_earlier', 'action' => 'refund', 'transaction_id' => 'txn_october', 'status' => 'approved', 'created_at' => '2026-12-11T09:59:59Z', 'totals' => ['total' => '6000']];

        $this->refund('october', ['how' => 'part', 'amount' => '60', 'reason' => 'Charged twice']);
        $this->settleRuns('2026-12-11T10:06:00Z');
        self::assertSame(['unmade', null], $this->stored());
    }

    #[Test]
    public function anApprovalWhoseAnswerWasLostLeavesAwaitingAndIsNotAskedTwice(): void
    {
        $this->paid('october', 24900);
        $this->signIn($this->ana);
        $this->refund('october', ['how' => 'full', 'reason' => 'Paused, ticket 4255']);
        $this->signIn($this->ada);
        $this->losing = 'error';

        $approved = $this->decide($this->awaitingId(), 'approve', []);
        self::assertSame(['requested', 24900, true], [$approved['status'], $approved['amount'], $approved['unheard']]);
        self::assertSame([], $this->invoices()['awaitingRefunds']);
        self::assertSame(['paid', 0, 'requested', 24900], $this->shown('october'));
        self::assertEqualsCanonicalizing(['organisation.refund_asked', 'organisation.refund_approved'], $this->organisationLog());

        self::assertSame('requested', $this->decide($approved['id'], 'approve', [])['status'], 'Approve it again answers as the first did');
        $this->decide($approved['id'], 'decline', ['reason' => 'Too late'], 409);
        self::assertSame('requested', $this->body()['refund'] ?? null, 'Decline finds it approved');
        self::assertCount(1, $this->adjustmentsAsked());

        self::assertSame(1, $this->settleRuns('2026-12-11T10:06:00Z'));
        self::assertSame(['refunded', 24900, null, null], $this->shown('october'));
    }

    #[Test]
    public function anApprovalPaddleNeverMadeEndsAsRefundNotMade(): void
    {
        $this->paid('october', 24900);
        $this->signIn($this->ana);
        $this->refund('october', ['how' => 'full', 'reason' => 'Paused, ticket 4255']);
        $this->signIn($this->ada);
        $this->answers['POST /adjustments'][] = new MockResponse('', ['error' => 'Paddle could not be reached.']);

        $this->decide($this->awaitingId(), 'approve', []);
        $this->settleRuns('2026-12-11T10:06:00Z');
        self::assertSame(['paid', 0, 'unmade', 24900], $this->shown('october'));
        self::assertSame([], $this->invoices()['awaitingRefunds'], 'it does not come back to Awaiting approval');
    }

    #[Test]
    public function theSameAskSentAgainIsAnsweredAsItWasAndNeverReachesPaddleTwice(): void
    {
        $this->paid('october', 24900);
        $this->signIn($this->ana);
        $this->losing = 'error';
        $sent = ['how' => 'part', 'amount' => '60', 'reason' => 'Charged twice'];

        $first = $this->refund('october', $sent, 200, 'dialog-1');
        $again = $this->refund('october', $sent, 200, 'dialog-1');
        self::assertSame($first, $again);
        self::assertCount(1, $this->adjustmentsAsked());

        $this->refund('october', [...$sent, 'amount' => '61'], 409, 'dialog-1');
        self::assertSame('in_flight', $this->body()['refund'] ?? null, 'with a field changed it is a new ask');
        self::assertCount(1, $this->adjustmentsAsked());

        $this->settleRuns('2026-12-11T10:06:00Z');
        self::assertSame('refunded', $this->refund('october', $sent, 200, 'dialog-1')['status'], 'answered as it now stands');
        self::assertCount(1, $this->adjustmentsAsked());
    }

    #[Test]
    public function aKeyLongerThan255CharactersIsRefusedAndNothingIsAsked(): void
    {
        $this->paid('october', 24900);
        $this->signIn($this->ana);
        $sent = ['how' => 'part', 'amount' => '60', 'reason' => 'Charged twice'];

        $this->refund('october', $sent, 400, Str\repeat('k', 256));
        self::assertSame(['idempotency_key_required', 'The Idempotency-Key is longer than 255 characters. Nothing was refunded.'], [Str\after_last(Type\string()->coerce($this->body()['type'] ?? ''), '/'), $this->body()['detail'] ?? null]);
        self::assertSame([], $this->adjustmentsAsked());

        self::assertSame('requested', $this->refund('october', $sent, 200, Str\repeat('k', 255))['status']);
    }

    #[Test]
    public function aRefundKeptWhenTheApiStoppedAfterAskingPaddleIsSettledFromPaddle(): void
    {
        $this->paid('october', 24900);
        $this->signIn($this->ana);
        $this->losing = 'stopped';

        $this->refund('october', ['how' => 'part', 'amount' => '60', 'reason' => 'Charged twice'], 500);
        self::assertSame(['requested', null], $this->stored(), 'kept before Paddle was asked, and Paddle\'s answer never saved');
        self::assertSame(['organisation.refund_requested'], $this->organisationLog());
        self::assertSame(['paid', 0, 'requested', 6000], $this->shown('october'));
        $this->refund('october', ['how' => 'part', 'amount' => '60', 'reason' => 'Again'], 409);

        self::assertSame(1, $this->settleRuns('2026-12-11T10:06:00Z'));
        self::assertSame(['refunded', 'adj_1'], $this->stored());
        self::assertSame(['paid', 6000, null, null], $this->shown('october'));
    }

    #[Test]
    public function aRunThatCannotReachPaddleSettlesNothingAndTheNextSettlesIt(): void
    {
        $this->paid('october', 24900);
        $this->signIn($this->ana);
        $this->losing = 'error';
        $this->refund('october', ['how' => 'part', 'amount' => '60', 'reason' => 'Charged twice']);
        $this->unreachable = true;

        self::assertSame(0, $this->settleRuns('2026-12-11T10:06:00Z'));
        self::assertSame(['requested', null], $this->stored());
        self::assertTrue(Iter\any($this->logs->getRecords(), static fn (LogRecord $record): bool => Str\starts_with($record->message, 'Billing: the refunds run could not read Paddle\'s refunds of invoice SOI-october')));

        $this->unreachable = false;
        self::assertSame(1, $this->settleRuns('2026-12-11T10:11:00Z'));
        self::assertSame(['refunded', 'adj_1'], $this->stored());
    }

    #[Test]
    public function aRefundWhoseAnswerArrivedIsNeverTouchedByTheRun(): void
    {
        $this->paid('october', 24900);
        $this->signIn($this->ana);
        self::assertFalse($this->refund('october', ['how' => 'part', 'amount' => '60', 'reason' => 'Charged twice'])['unheard']);

        self::assertSame(0, $this->settleRuns('2026-12-11T10:30:00Z'));
        self::assertSame(['requested', 'adj_1'], $this->stored());
        self::assertSame([], Vec\filter($this->asked, static fn (array $one): bool => Str\starts_with($one[0], 'GET /adjustments')), 'Paddle is not even read');
    }

    #[Test]
    public function aRefundIsRefusedWithoutTheBillingPermission(): void
    {
        $this->paid('october', 24900);
        $invoice = $this->invoiceId('october');
        $this->signIn($this->ana);
        $id = Type\string()->coerce($this->refund('october', ['how' => 'full', 'reason' => 'Goodwill'])['id']);
        $kemi = $this->account('kemi@soirely.test', 'Kemi Bello');
        self::onboard($kemi, withOrganisation: false);

        foreach ([$this->ownerOf(), $kemi] as $who) {
            $this->signIn($who);

            foreach (['/invoices/' . $invoice . '/refunds', '/refunds/' . $id . '/approve', '/refunds/' . $id . '/decline', '/refunds/' . $id . '/withdraw'] as $route) {
                $this->client->jsonRequest('POST', $this->path($route), ['how' => 'full', 'reason' => 'Goodwill']);
                self::assertResponseStatusCodeSame(404, $route);
                self::assertArrayNotHasKey('organisation', $this->body());
            }
        }

        self::assertSame(1, $this->rows('SELECT COUNT(*) FROM payment_refunds'));
        $this->signIn($this->ana);
        self::assertSame('awaiting', $this->payment('october')['refund']['status'] ?? null);
        self::assertSame([], $this->adjustmentsAsked());
    }

    /**
     * @param array<string, string> $body
     *
     * @return array<string, mixed>
     */
    private function refund(string $id, array $body, int $status = 200, ?string $key = null): array
    {
        $this->client->jsonRequest('POST', $this->path('/invoices/' . $this->invoiceId($id) . '/refunds'), $body, null === $key ? [] : ['HTTP_IDEMPOTENCY_KEY' => $key]);
        self::assertResponseStatusCodeSame($status, (string) $this->client->getResponse()->getContent());

        return 200 === $status ? $this->body() : [];
    }

    /** @return array{?string, int, ?string, ?int} the payment's status and refunded figure, and the refund it shows with its amount */
    private function shown(string $id): array
    {
        $payment = $this->payment($id);

        return [$payment['status'], $payment['refunded'], $payment['refund']['status'] ?? null, $payment['refund']['amount'] ?? null];
    }

    /** @return array{string, ?string} the last refund's status and adjustment as kept */
    private function stored(): array
    {
        $row = Type\shape(['status' => Type\string(), 'adjustment_ref' => Type\nullable(Type\string())])->coerce(self::em()->getConnection()->fetchAssociative('SELECT status, adjustment_ref FROM payment_refunds ORDER BY asked_at DESC, id DESC LIMIT 1'));

        return [$row['status'], $row['adjustment_ref']];
    }

    private function awaitingId(): string
    {
        return Type\string()->coerce(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->invoices()['awaitingRefunds'])[0]['id'] ?? null);
    }

    /** @return int how many refunds the run settled, the command's own line read */
    private function settleRuns(string $at): int
    {
        self::mockTime(new DateTimeImmutable($at));
        // A run has an entity manager of its own; the request refused before it closed the one the test shares.
        self::serviceById('doctrine', ManagerRegistry::class)->resetManager();
        $output = new BufferedOutput();
        self::assertSame(0, self::service(SettleRefundsCommand::class)(new SymfonyStyle(new ArrayInput([]), $output)));
        self::em()->clear();

        return (int) (Str\before(Str\after($output->fetch(), 'Refunds settled: ') ?? '', '.') ?? '-1');
    }

    /**
     * @param array<string, string> $body
     *
     * @return array<string, mixed>
     */
    private function decide(mixed $id, string $how, array $body, int $status = 200): array
    {
        $this->client->jsonRequest('POST', $this->path('/refunds/' . Type\string()->coerce($id) . '/' . $how), $body);
        self::assertResponseStatusCodeSame($status, (string) $this->client->getResponse()->getContent());

        return $this->body();
    }

    /** @return array<string, mixed> */
    private function invoices(): array
    {
        $this->client->request('GET', $this->path('/invoices'));
        self::assertResponseIsSuccessful();

        return $this->body();
    }

    /** @return array{status: ?string, refunded: int, refund: ?array{id: string, status: string, amount: int}, ...} */
    private function payment(string $id): array
    {
        foreach (Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->invoices()['invoices']) as $invoice) {
            if ('SOI-' . $id === $invoice['number']) {
                return Type\shape([
                    'status' => Type\nullable(Type\string()),
                    'refunded' => Type\int(),
                    'refund' => Type\nullable(Type\shape(['id' => Type\string(), 'status' => Type\string(), 'amount' => Type\int()])),
                ], true)->coerce($invoice);
            }
        }

        self::fail('No invoice SOI-' . $id . '.');
    }

    private function customerSees(string $number): ?string
    {
        return Type\nullable(Type\string())->coerce(self::em()->getConnection()->fetchOne('SELECT status FROM invoices WHERE number = ?', [$number]));
    }

    private function invoiceId(string $id): string
    {
        return Type\string()->coerce(self::em()->getConnection()->fetchOne('SELECT id FROM invoices WHERE provider_ref = ?', ['txn_' . $id]));
    }

    private function paid(string $id, int $total, string $currency = 'USD'): void
    {
        $this->transactions[$id] = [
            'id' => 'txn_' . $id,
            'status' => 'completed',
            'invoice_number' => 'SOI-' . $id,
            'billed_at' => '2026-12-01T09:00:00Z',
            'updated_at' => '2026-12-01T09:00:00Z',
            'currency_code' => $currency,
            'subscription_id' => null,
            'custom_data' => ['organisation_id' => $this->organisation->getId()->toRfc4122()],
            'items' => [['price' => ['description' => 'Credits', 'custom_data' => null]]],
            'details' => [
                'totals' => ['grand_total' => (string) $total],
                'line_items' => [['id' => 'txnitm_' . $id, 'totals' => ['total' => (string) $total], 'product' => ['name' => 'Credits']]],
                'adjusted_totals' => null,
            ],
        ];
        $this->deliver(['event_id' => 'evt_' . $id, 'event_type' => 'transaction.updated', 'occurred_at' => '2026-12-01T09:00:00Z', 'data' => $this->transactions[$id]]);
    }

    /** An approved one is read again off the transaction, now `$adjusted` left of it. */
    private function settle(string $adjustment, string $id, string $status, ?int $adjusted = null): void
    {
        if (null !== $adjusted) {
            $details = Type\dict(Type\string(), Type\mixed())->coerce($this->transactions[$id]['details']);
            $details['adjusted_totals'] = ['grand_total' => (string) $adjusted];
            $this->transactions[$id]['details'] = $details;
            $this->transactions[$id]['updated_at'] = '2026-12-11T11:00:00Z';
        }

        $this->deliver(['event_id' => 'evt_' . $adjustment . '_' . $status, 'event_type' => 'adjustment.updated', 'occurred_at' => '2026-12-11T11:00:00Z', 'data' => [
            'id' => $adjustment, 'action' => 'refund', 'status' => $status, 'transaction_id' => 'txn_' . $id,
        ]]);
    }

    /** @param array<string, mixed> $options */
    private function paddle(string $method, string $url, array $options): MockResponse
    {
        $path = Str\strip_prefix($url, 'https://paddle.test');
        $asked = $method . ' ' . $path;
        $body = isset($options['body']) ? Json\decode(Type\string()->coerce($options['body'])) : null;
        $this->asked[] = [$asked, $body];

        if ([] !== ($this->answers[$asked] ?? [])) {
            return Type\instance_of(MockResponse::class)->coerce(\array_shift($this->answers[$asked]));
        }

        if ('POST /adjustments' === $asked) {
            ++$this->adjustments;
            $made = 'adj_' . $this->adjustments;

            if (null !== $this->losing) {
                $this->held[] = ['id' => $made, 'action' => 'refund', 'transaction_id' => $body['transaction_id'] ?? null, 'status' => $this->heldAs, 'created_at' => '2026-12-11T10:00:01.123456Z', 'totals' => ['total' => (string) $this->refundTotal($body)]];

                if ('stopped' === $this->losing) {
                    throw new Error('The API stopped between asking Paddle and saving its answer.');
                }

                return new MockResponse('', ['http_code' => 500]);
            }

            return self::answer(['id' => $made, 'status' => 'pending_approval']);
        }

        if (Str\starts_with($asked, 'GET /adjustments?')) {
            $this->heldWhileRead[] = $this->paymentHeld($path);

            return $this->unreachable ? new MockResponse('', ['error' => 'Paddle could not be reached.']) : self::answer($this->held);
        }

        foreach ($this->transactions as $id => $transaction) {
            if ('GET /transactions/txn_' . $id === $asked) {
                return self::answer($transaction);
            }
        }

        self::fail('Paddle was asked ' . $asked . '.');
    }

    /** The test's transaction holds every payment's transaction-level lock, so only the run's own session lock tells: unlocking succeeds only on that, and it is taken again. */
    private function paymentHeld(string $path): bool
    {
        $transaction = Str\before(Str\after($path, 'transaction_id=') ?? '', '&') ?? '';
        $connection = self::em()->getConnection();

        if (true !== $connection->fetchOne('SELECT pg_advisory_unlock(hashtext(:ref))', ['ref' => $transaction])) {
            return false;
        }

        $connection->executeQuery('SELECT pg_advisory_lock(hashtext(:ref))', ['ref' => $transaction]);

        return true;
    }

    private function refundTotal(mixed $body): int
    {
        $asked = Type\shape(['transaction_id' => Type\string(), 'type' => Type\string(), 'items' => Type\optional(Type\vec(Type\shape(['amount' => Type\numeric_string()], true)))], true)->coerce($body);

        if ('full' === $asked['type']) {
            $transaction = Type\shape(['details' => Type\shape(['totals' => Type\shape(['grand_total' => Type\numeric_string()], true)], true)], true)->coerce($this->transactions[Str\strip_prefix($asked['transaction_id'], 'txn_')]);

            return (int) $transaction['details']['totals']['grand_total'];
        }

        return Math\sum(Vec\map($asked['items'] ?? [], static fn (array $item): int => (int) $item['amount']));
    }

    /** @return list<array<string, mixed>> */
    private function adjustmentsAsked(): array
    {
        return Vec\map(
            Vec\filter($this->asked, static fn (array $one): bool => 'POST /adjustments' === $one[0]),
            static fn (array $one): array => Type\dict(Type\string(), Type\mixed())->coerce($one[1]),
        );
    }

    /** @return array<string, mixed> the last */
    private function adjustmentAsked(): array
    {
        $all = $this->adjustmentsAsked();

        return Iter\last($all) ?? self::fail('Nothing was asked of Paddle.');
    }

    private static function answer(mixed $data): MockResponse
    {
        return new MockResponse(Json\encode(['data' => $data]), ['http_code' => 200]);
    }

    /** @param array<string, mixed> $error */
    private static function refused(int $status, array $error): MockResponse
    {
        return new MockResponse(Json\encode(['error' => $error]), ['http_code' => $status]);
    }

    /** @param array<string, mixed> $event */
    private function deliver(array $event): void
    {
        $body = Json\encode($event);
        $at = Clock::get()->now()->getTimestamp();
        $this->client->request('POST', '/api/webhooks/paddle', server: ['HTTP_PADDLE_SIGNATURE' => $this->signature($body, $at)], content: $body);
        self::assertResponseStatusCodeSame(200);
        self::em()->clear();
    }

    private function signature(string $body, int $at, #[SensitiveParameter] string $secret = self::SECRET): string
    {
        return 'ts=' . $at . ';h1=' . \hash_hmac('sha256', $at . ':' . $body, $secret);
    }

    /** @return array{actor_type: string, actor_label: ?string, organisation_id: ?string, changes: array<string, mixed>} */
    private function audit(string $action): array
    {
        $row = Type\shape(['actor_type' => Type\string(), 'actor_label' => Type\nullable(Type\string()), 'organisation_id' => Type\nullable(Type\string()), 'changes' => Type\string()])->coerce(self::em()->getConnection()->fetchAssociative('SELECT actor_type, actor_label, organisation_id, changes::text AS changes FROM audit_entries WHERE action = ? ORDER BY occurred_at DESC LIMIT 1', [$action]));

        return [...$row, 'changes' => Json\typed($row['changes'], Type\dict(Type\string(), Type\mixed()))];
    }

    /** @return list<string> the refund lines in the organisation's Audit log */
    private function organisationLog(string $action = 'organisation.refund_%'): array
    {
        return Type\vec(Type\string())->coerce(self::em()->getConnection()->fetchFirstColumn('SELECT action FROM audit_entries WHERE organisation_id = ? AND action LIKE ?', [$this->organisation->getId()->toRfc4122(), $action]));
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

    /** @return array<string, string> each field's first refusal */
    private function violations(): array
    {
        $violations = Type\vec(Type\shape(['propertyPath' => Type\string(), 'message' => Type\string()], true))->coerce($this->body()['violations'] ?? []);
        $first = [];

        foreach ($violations as $violation) {
            $first[$violation['propertyPath']] ??= $violation['message'];
        }

        return $first;
    }

    private function ownerOf(): User
    {
        return Type\instance_of(User::class)->coerce(self::em()->getRepository(User::class)->findOneBy(['name' => 'Funmi Adeyemi']));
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

    private function path(string $rest): string
    {
        return '/api/support/organisations/' . $this->organisation->getId()->toRfc4122() . '/billing' . $rest;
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
