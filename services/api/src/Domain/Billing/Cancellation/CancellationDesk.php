<?php

declare(strict_types=1);

namespace App\Domain\Billing\Cancellation;

use App\Entity\Invoice;
use App\Entity\NoticeEvidence;
use App\Entity\Organisation;
use App\Entity\PaymentAdjustment;
use App\Entity\PaymentRefund;
use App\Entity\SupportCancellation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\InvoiceStatus;
use App\Enum\NoticeEvidenceKind;
use App\Http\Exception\ApiException;
use App\Repository\InvoiceRepository;
use App\Repository\NoticeEvidenceRepository;
use App\Repository\PaymentAdjustmentRepository;
use App\Repository\PaymentRefundRepository;
use App\Repository\SupportCancellationRepository;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** What billing support does with a consumer's immediate cancellation (sc-202823). Each act checks the record as it stands under the organisation's lock, and answers with what to tell the agent.
 *  @phpstan-import-type Message from CancellationBook
 *  @phpstan-import-type Record from CancellationBook
 *  @phpstan-import-type Form from CaseChecks
 *  @phpstan-import-type Refusals from CaseChecks
 *
 *  @phpstan-type Told list<array{code: string, params: array<string, mixed>}> */
final readonly class CancellationDesk
{
    public const string RECORDED = 'organisation.cancellation_recorded';
    public const string MESSAGE_ADDED = 'organisation.cancellation_message_added';
    public const string PURCHASE_CORRECTED = 'organisation.cancellation_purchase_corrected';
    public const string SENT_CORRECTED = 'organisation.cancellation_sent_corrected';
    public const string HANDED_OFF = 'organisation.cancellation_handed_off';
    public const string ACKNOWLEDGED = 'organisation.cancellation_acknowledged';
    public const string AMOUNT_KEPT = 'organisation.cancellation_amount_kept';
    public const string PROOF_RECORDED = 'organisation.cancellation_proof_recorded';
    public const string REFUND_MATCHED = 'organisation.cancellation_refund_matched';
    public const string FOLLOWED_UP = 'organisation.cancellation_followed_up';
    public const string CLOSED = 'organisation.cancellation_closed';
    public const string NOTICE_RECORDED = 'organisation.cancellation_notice_recorded';

    private const int LONGEST = 2000;

    public function __construct(
        private EntityManagerInterface $entityManager,
        private SupportCancellationRepository $supportCancellationRepository,
        private InvoiceRepository $invoiceRepository,
        private PaymentRefundRepository $paymentRefundRepository,
        private PaymentAdjustmentRepository $paymentAdjustmentRepository,
        private NoticeEvidenceRepository $noticeEvidenceRepository,
        private CancellationLoader $cancellationLoader,
        private CancellationShelf $cancellationShelf,
        private ClockInterface $clock,
    ) {
    }

    /** @param Form $form
     *  @return ?array{choices: list<array<string, mixed>>, separate: string, number: string, interval: string, where: string} */
    public function question(Organisation $organisation, array $form): ?array
    {
        $form = self::trimmed($form);
        $book = $this->cancellationLoader->of($organisation);
        $invoiceId = $form['purchase'] ?? '';
        $message = CaseChecks::messageIn($form);

        if (CaseChecks::NOT_LISTED !== $invoiceId) {
            self::ofThis($book, $invoiceId);
        }

        if (!Iter\contains_key($book->purchases, $invoiceId) || null !== MessageFiler::heldIn($book, $message)) {
            return null;
        }

        $question = MessageFiler::question($book, $message, $invoiceId);
        $purchase = $book->purchases[$invoiceId];

        return null === $question ? null : [
            'choices' => Vec\map($question['choices'], static function (array $choice) use ($book, $message): array {
                $case = $book->case($choice['id']) ?? throw new LogicException('Only a case of this organisation is offered.');

                return [
                    'id' => $choice['id'],
                    'number' => $book->numberOf($choice['invoiceId']),
                    'sent' => CancellationBook::sent($case),
                    'closed' => null !== CancellationBook::closure($case),
                    'how' => $choice['how'],
                    'first' => CaseEditor::isFirstOn($case, $message),
                ];
            }),
            'separate' => $question['separate'],
            'number' => $purchase['number'],
            'interval' => $purchase['interval'],
            'where' => 'uk' === $purchase['where'] ? 'uk' : 'other',
        ];
    }

    /** @param Form $form
     *  @return Told */
    public function record(Organisation $organisation, User $staff, array $form, string $locale): array
    {
        $form = self::trimmed($form);

        return $this->holding($organisation, false, function (CancellationBook $book) use ($organisation, $staff, $form, $locale): array {
            $invoiceId = $form['purchase'] ?? '';

            if (CaseChecks::NOT_LISTED !== $invoiceId) {
                self::ofThis($book, $invoiceId);
            }

            self::refuse(new CaseChecks($book, new CancellationWording($locale))->record($form));
            $message = CaseChecks::messageIn($form);
            $joined = MessageFiler::joins($book, $message, $invoiceId, $form['belongs'] ?? '');

            if (null === $joined) {
                return $this->start($organisation, $staff, $book, $message, $invoiceId, MessageFiler::SEPARATE === ($form['belongs'] ?? '') ? $form['separate'] ?? null : null);
            }

            $held = CaseEditor::held($joined, $message);

            return null === $held
                ? $this->addMessage($organisation, $staff, $book, $joined, $message, $invoiceId, $form['link'] ?? '')
                : self::already($book, $joined, $held, $message, $invoiceId);
        });
    }

    /** @param Form $form
     *  @return Told */
    public function act(Organisation $organisation, User $staff, string $caseId, string $act, array $form, string $locale): array
    {
        $form = self::trimmed($form);

        return $this->holding($organisation, Iter\contains(['purchase', 'match', 'close'], $act), function (CancellationBook $book) use ($organisation, $staff, $caseId, $act, $form, $locale): array {
            $case = $book->case($caseId) ?? throw ApiException::notFound('access.not_found');

            if (!Iter\contains($book->acts($case), $act)) {
                throw ApiException::conflict('cancellation.changed');
            }

            $checks = new CaseChecks($book, new CancellationWording($locale));

            if ('purchase' === $act) {
                self::ofThis($book, $form['purchase'] ?? '');
                self::refuse($checks->purchase($case, $form));

                return $this->correctPurchase($organisation, $staff, $book, $case, $form);
            }

            if ('match' === $act) {
                self::ofThis($book, $form['payment'] ?? '');
                self::refuse($checks->match($case, $form));

                return $this->match($organisation, $staff, $book, $case, $form, $checks);
            }

            self::refuse(match ($act) {
                'sent' => $checks->sentOn($case, $form),
                'handoff' => $checks->handoff($form),
                'acknowledged' => $checks->acknowledged($form),
                'kept' => $checks->kept($case, $form),
                'proof' => CaseChecks::proof($form),
                'follow' => CaseChecks::followUp($form),
                'close' => $checks->close($case, $form),
                default => CaseChecks::reopen($form),
            });

            [$next, $action, $code, $params, $record] = $this->changed($book, $case, $staff, $act, $form, $checks);
            $this->cancellationShelf->audit($organisation, $staff, $action, $caseId, $book->numberOf($case->invoiceId), $record);

            return [['code' => $code, 'params' => $params], ...$this->keep($organisation, $staff, $book, $book->with($next), $case, isAddition: false, byHand: 'reopen' === $act)];
        });
    }

    /** @param Form $form */
    public function notice(Organisation $organisation, User $staff, string $invoiceId, array $form, string $locale): void
    {
        $form = self::trimmed($form);

        $this->holding($organisation, false, function (CancellationBook $book) use ($organisation, $staff, $invoiceId, $form, $locale): array {
            if (!Iter\contains_key($book->purchases, $invoiceId)) {
                throw ApiException::notFound('access.not_found');
            }

            $corrects = $form['corrects'] ?? '';
            $entries = $book->notices[$invoiceId] ?? [];
            $wrong = null;

            if ('' !== $corrects) {
                $wrong = Iter\first(Vec\filter($entries, static fn (array $entry): bool => $entry['id'] === $corrects)) ?? throw ApiException::notFound('access.not_found');

                if (Iter\any($entries, static fn (array $entry): bool => $entry['corrects'] === $corrects)) {
                    throw ApiException::conflict('cancellation.changed');
                }
            }

            self::refuse(new CaseChecks($book, new CancellationWording($locale))->notice($form, $wrong, $invoiceId));
            $kind = NoticeEvidenceKind::from($form['kind'] ?? '');
            $utc = new DateTimeZone('UTC');
            $entry = new NoticeEvidence(
                $organisation,
                $this->invoice($invoiceId),
                $kind,
                $kind->needsDay() ? new DateTimeImmutable($form['on'] ?? '', $utc) : null,
                $form['source'] ?? '',
                new DateTimeImmutable($form['dated'] ?? '', $utc),
                $this->clock->now()->setTimezone($utc),
                $staff->getName(),
                null === $wrong ? null : $this->noticeEvidenceRepository->find(Uuid::fromString($wrong['id'])),
                null === $wrong ? null : $form['wrong'] ?? '',
            );
            $this->entityManager->persist($entry);
            $this->entityManager->flush();
            $this->cancellationShelf->audit($organisation, $staff, self::NOTICE_RECORDED, null, $book->numberOf($invoiceId), Dict\filter($form, static fn (string $value): bool => '' !== $value));
            $this->cancellationShelf->keep($organisation, $this->cancellationLoader->of($organisation), $staff);

            return [];
        });
    }

    /** @param Message $message
     *  @return Told */
    private function start(Organisation $organisation, User $staff, CancellationBook $book, array $message, string $invoiceId, ?string $separate): array
    {
        /** @var Record $record */
        $record = ['messages' => [$message], 'acknowledged' => null, 'kept' => null, 'proof' => null, 'separate' => $separate, 'purchaseBefore' => [], 'followUps' => [], 'closures' => []];
        $case = new SupportCancellation($organisation, $this->invoice($invoiceId), $record);
        $this->entityManager->persist($case);
        $this->cancellationShelf->audit($organisation, $staff, self::RECORDED, $case->getId()->toRfc4122(), $book->numberOf($invoiceId), ['received' => $message, 'separate' => $separate]);
        $this->entityManager->flush();

        return [['code' => 'recorded', 'params' => []]];
    }

    /** @param Message $message
     *  @return Told */
    private function addMessage(Organisation $organisation, User $staff, CancellationBook $book, Cancellation $case, array $message, string $invoiceId, string $link): array
    {
        $from = $book->numberOf($case->invoiceId);
        $to = $book->numberOf($invoiceId);
        $moves = MessageFiler::moves($book, $case, $message, $invoiceId);
        $first = CaseEditor::isFirstOn($case, $message);
        $next = $moves
            ? CaseEditor::movedBy($case, $message, $invoiceId, $to, $link, $book->now, $staff->getName())
            : CaseEditor::withMessage($case, $message);
        $sent = CancellationBook::sent($next);
        $this->cancellationShelf->audit($organisation, $staff, $moves ? self::PURCHASE_CORRECTED : self::MESSAGE_ADDED, $case->id, $moves ? $to : $from, ['received' => $message, 'evidence' => $link], $moves ? $from : null);

        return [
            $moves
                ? ['code' => 'moved', 'params' => ['from' => $from, 'to' => $to, 'sent' => $sent, 'first' => $first]]
                : ['code' => 'added', 'params' => ['number' => $case->invoiceId === $invoiceId ? null : $from, 'sent' => $sent]],
            ...$this->keep($organisation, $staff, $book, $book->with($next), $case, isAddition: true),
        ];
    }

    /** @param Message $held
     * @param Message $message
     *
     *  @return Told */
    private static function already(CancellationBook $book, Cancellation $case, array $held, array $message, string $invoiceId): array
    {
        $number = $case->invoiceId === $invoiceId ? null : $book->numberOf($case->invoiceId);
        $same = CaseChecks::isSame($held['sent'], $message['sent']) || 'mistake' === (CancellationBook::closure($case)['what'] ?? null);
        $told = [$same
            ? ['code' => 'already', 'params' => ['number' => $number]]
            : ['code' => 'alreadyOther', 'params' => ['number' => $number, 'dated' => null !== CancellationBook::sent($case)]]];

        if (null !== $number && !Iter\contains($book->laterCharges($case), $invoiceId)) {
            $told[] = ['code' => 'alreadyElsewhere', 'params' => ['number' => $book->numberOf($invoiceId)]];
        }

        return $told;
    }

    /** @param Form $form
     *  @return Told */
    private function correctPurchase(Organisation $organisation, User $staff, CancellationBook $book, Cancellation $case, array $form): array
    {
        $invoiceId = $form['purchase'] ?? '';
        $into = $book->caseOn($invoiceId);
        $from = $book->numberOf($case->invoiceId);
        $to = $book->numberOf($invoiceId);
        $why = $form['why'] ?? '';
        $proof = $form['proof'] ?? '';

        if (null === $into) {
            $next = $book->with(CaseEditor::withPurchase($case, $invoiceId, $to, CaseEditor::typed($why), $proof, $book->now, $staff->getName()));
        } else {
            $next = $book
                ->with(CaseEditor::joined($into, $case))
                ->with(CaseEditor::moved($case, $into->id, $why, $proof, $book->now, $staff->getName()))
                ->relinked($case->id, $into->id);
            $this->relink($case->id, $into->id);
        }

        $this->cancellationShelf->audit($organisation, $staff, self::PURCHASE_CORRECTED, $case->id, $to, ['why' => $why, 'evidence' => $proof, 'into' => $into?->id], $from);

        return [
            null === $into ? ['code' => 'purchaseSaved', 'params' => ['from' => $from, 'to' => $to]] : ['code' => 'purchaseJoined', 'params' => ['number' => $to]],
            ...$this->keep($organisation, $staff, $book, $next, $into ?? $case),
        ];
    }

    private function relink(string $from, string $into): void
    {
        $was = $this->supportCancellationRepository->find(Uuid::fromString($from));
        $now = $this->supportCancellationRepository->find(Uuid::fromString($into));

        foreach ([...$this->paymentRefundRepository->findBy(['cancellation' => $was]), ...$this->paymentAdjustmentRepository->findBy(['cancellation' => $was])] as $refund) {
            $refund->setCancellation($now);
        }
    }

    /** Ties a refund to the case, or records one Paddle handled directly. It asks Paddle for nothing.
     * @param Form $form
     *
     *  @return Told */
    private function match(Organisation $organisation, User $staff, CancellationBook $book, Cancellation $case, array $form, CaseChecks $checks): array
    {
        $kept = $this->supportCancellationRepository->find(Uuid::fromString($case->id));
        $which = [] === $book->matchable($case)['listed'] ? CaseChecks::OTHER : $form['which'] ?? '';

        if (CaseChecks::OTHER === $which) {
            $ref = ['adjustmentRef' => $form['adjustment'] ?? ''];

            if (null !== $this->paymentRefundRepository->findOneBy($ref) || null !== $this->paymentAdjustmentRepository->findOneBy($ref)) {
                self::refuse(['adjustment' => ['validation.cancellation_adjustment_taken']]);
            }

            $invoice = $this->invoice($form['payment'] ?? '');
            $refunded = 'refunded' === ($form['outcome'] ?? '');
            $refund = new PaymentAdjustment($invoice, $form['adjustment'] ?? '', $checks->minorOf($form['amount'] ?? '', $form['payment'] ?? '') ?? 0, $refunded, $this->clock->now()->setTimezone(new DateTimeZone('UTC')));
            $this->entityManager->persist($refund);
            $code = $refunded ? 'matchedRefunded' : 'matchedDeclined';

            if ($refunded) {
                $this->countRefund($book, $invoice, $refund->getAmount());
            }
        } else {
            $refund = $this->refundOf($which);
            $code = 'matched';
        }

        $refund->setCancellation($kept);
        $refund->setMatchedByName($staff->getName());
        $this->entityManager->flush();
        $this->cancellationShelf->audit($organisation, $staff, self::REFUND_MATCHED, $case->id, $refund->getInvoice()->getNumber(), ['adjustment' => $refund->getAdjustmentRef(), 'amount' => $refund->getAmount(), 'currency' => $refund->getInvoice()->getCurrency(), 'outcome' => $code]);

        return [['code' => $code, 'params' => []], ...$this->keep($organisation, $staff, $book, $this->cancellationLoader->of($organisation), $case)];
    }

    private function refundOf(string $id): PaymentRefund|PaymentAdjustment
    {
        return $this->paymentRefundRepository->find(Uuid::fromString($id))
            ?? $this->paymentAdjustmentRepository->find(Uuid::fromString($id))
            ?? throw ApiException::conflict('cancellation.changed');
    }

    /** Only up to what the refunds known here add to: Paddle may have counted this one on the payment already, and its next word on the transaction stands. */
    private function countRefund(CancellationBook $book, Invoice $invoice, int $amount): void
    {
        $known = Math\sum(Vec\map(
            Vec\filter($book->payments[$invoice->getId()->toRfc4122()]['answers'], static fn (array $answer): bool => 'refunded' === $answer['look']),
            static fn (array $answer): int => $answer['cents'],
        ));
        $invoice->setRefunded(Math\minva($invoice->getTotal(), Math\maxva($invoice->getRefunded(), $known + $amount)));

        if ($invoice->getRefunded() >= $invoice->getTotal()) {
            $invoice->setStatus(InvoiceStatus::Refunded);
        }
    }

    /** @param Form $form
     *  @return array{0: Cancellation, 1: string, 2: string, 3: array<string, mixed>, 4: array<string, mixed>} the case, the audited action, what to tell the agent, and what is kept in the trail */
    private function changed(CancellationBook $book, Cancellation $case, User $staff, string $act, array $form, CaseChecks $checks): array
    {
        $at = CaseChecks::instant($form, 'date', 'time') ?? $book->now;
        $by = $staff->getName();
        $record = $case->record;

        switch ($act) {
            case 'sent':
                $index = (int) ($form['message'] ?? 0);
                $index = Iter\contains_key($record['messages'], $index) ? $index : 0;
                $was = $record['messages'][$index]['sent'];
                $sent = CaseChecks::sent($form) ?? throw new LogicException('Checked just above.');
                $next = CaseEditor::redated($case, $index, $sent, $form['proof'] ?? '', $form['why'] ?? '', $book->now, $by);

                return [
                    $next,
                    self::SENT_CORRECTED,
                    null === $was ? 'sentRecorded' : 'sentCorrected',
                    ['from' => $was, 'to' => $sent],
                    ['received' => $record['messages'][$index]['keptAt'], 'from' => $was, 'to' => $sent, 'evidence' => $form['proof'] ?? '', 'why' => $form['why'] ?? ''],
                ];
            case 'handoff':
                $failed = 'failed' === ($form['how'] ?? '');
                $handoff = ['kind' => $failed ? 'failed' : 'passed', 'at' => $at, 'why' => $failed ? $form['why'] ?? '' : null];

                return [
                    CaseEditor::changed($case, ['messages' => [[...$record['messages'][0], 'handoff' => $handoff], ...Vec\slice($record['messages'], 1)]]),
                    self::HANDED_OFF,
                    $failed ? 'handoffFailed' : 'handoffPassed',
                    [],
                    ['from' => $record['messages'][0]['handoff'], 'to' => $handoff],
                ];
            case 'acknowledged':
                $acknowledged = ['by' => $form['by'] ?? '', 'at' => $at, 'channel' => $form['channel'] ?? '', 'states' => $form['states'] ?? ''];

                return [CaseEditor::changed($case, ['acknowledged' => $acknowledged]), self::ACKNOWLEDGED, 'acknowledged', [], ['from' => $record['acknowledged'], 'to' => $acknowledged]];
            case 'kept':
                $kept = ['cents' => $checks->minorOf($form['amount'] ?? '', $case->invoiceId) ?? 0, 'evidence' => $form['evidence'] ?? ''];

                return [CaseEditor::changed($case, ['kept' => $kept]), self::AMOUNT_KEPT, 'kept', [], ['from' => $record['kept'], 'to' => $kept, 'currency' => $book->payments[$case->invoiceId]['currency']]];
            case 'proof':
                $proof = ['information' => $form['information'] ?? '', 'request' => $form['request'] ?? ''];

                return [CaseEditor::changed($case, ['proof' => $proof]), self::PROOF_RECORDED, 'proof', [], $proof];
            case 'follow':
                $followUp = ['at' => $book->now, 'by' => $by, 'did' => $form['did'] ?? '', 'keptAt' => $form['keptAt'] ?? ''];

                return [CaseEditor::changed($case, ['followUps' => [$followUp, ...$record['followUps']]]), self::FOLLOWED_UP, 'followed', [], $followUp];
            case 'close':
                $late = 'late' === ($form['what'] ?? '');
                $legal = $late ? $form['legal'] ?? '' : '';
                $closure = [
                    'what' => $late ? 'late' : 'mistake',
                    'lastDay' => $late ? $form['lastDay'] ?? '' : null,
                    'legal' => '' === $legal ? null : $legal,
                    'reason' => $form['reason'] ?? '',
                    'keptAt' => $form['keptAt'] ?? '',
                    'at' => $book->now,
                    'by' => $by,
                    'reopened' => null,
                ];

                return [CaseEditor::closed($case, $closure), self::CLOSED, $late ? 'closedLate' : 'closedMistake', [], $closure];
            default:
                $reopening = ['why' => CaseEditor::typed($form['why'] ?? ''), 'keptAt' => CaseEditor::typed($form['keptAt'] ?? ''), 'at' => $book->now, 'by' => $by];

                return [CaseEditor::reopened($case, $reopening), CancellationShelf::REOPENED, 'reopened', [], $reopening];
        }
    }

    /** @return Told */
    private function keep(Organisation $organisation, User $staff, CancellationBook $before, CancellationBook $next, Cancellation $was, bool $isAddition = false, bool $byHand = false): array
    {
        $wasOpen = $before->isOpen($was);
        $opened = $this->cancellationShelf->keep($organisation, $next, $staff);
        $now = $next->case($was->id) ?? $was;
        $code = match (true) {
            Iter\contains($opened, $was->id) => 'openAgain',
            !$wasOpen && !$byHand && $next->isOpen($now) => 'openAgain',
            $isAddition && null !== CancellationBook::closure($now) => 'stillClosed',
            default => null,
        };

        return null === $code ? [] : [['code' => $code, 'params' => []]];
    }

    /** @param callable(CancellationBook): Told $work
     *  @return Told */
    private function holding(Organisation $organisation, bool $payments, callable $work): array
    {
        return $this->entityManager->wrapInTransaction(function () use ($organisation, $payments, $work): array {
            if ($payments) {
                $this->cancellationShelf->lockPayments($organisation);
            }

            $this->cancellationShelf->lock($organisation);

            return $work($this->cancellationLoader->of($organisation));
        });
    }

    private function invoice(string $id): Invoice
    {
        return $this->invoiceRepository->find(Uuid::fromString($id)) ?? throw ApiException::notFound('access.not_found');
    }

    /** A payment that is not this organisation's is no different from one that does not exist. */
    private static function ofThis(CancellationBook $book, string $invoiceId): void
    {
        if ('' !== $invoiceId && !Iter\contains_key($book->purchases, $invoiceId)) {
            throw ApiException::notFound('access.not_found');
        }
    }

    /** @param Refusals $refusals */
    private static function refuse(array $refusals): void
    {
        if ([] === $refusals) {
            return;
        }

        $violations = [];

        foreach ($refusals as $field => $refusal) {
            $violations[] = ['propertyPath' => $field, 'message' => $refusal[0], 'code' => ErrorCode::ValidationFailed->value, 'parameters' => $refusal[1] ?? []];
        }

        throw ApiException::validation($violations);
    }

    /** @param Form $form
     *  @return Form */
    private static function trimmed(array $form): array
    {
        // PostgreSQL stores no NUL in text or JSON.
        $form = Dict\map($form, static fn (string $value): string => Str\trim(Str\replace($value, "\0", '')));
        $long = Dict\filter($form, static fn (string $value): bool => Str\length($value) > self::LONGEST);
        self::refuse(Dict\map($long, static fn (): array => ['validation.cancellation_long', ['count' => self::LONGEST]]));

        return $form;
    }
}
