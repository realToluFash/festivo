<?php

declare(strict_types=1);

namespace App\Domain\Billing\Cancellation;

use App\Audit\Auditor;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\Actor;
use App\Repository\InvoiceRepository;
use App\Repository\SupportCancellationRepository;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** Keeps an organisation's cases, one writer at a time, and opens again any the record then contradicts. Sends nothing, and changes no subscription or payment. */
final readonly class CancellationShelf
{
    public const string REOPENED = 'organisation.cancellation_reopened';

    /** The case, and what was recorded or changed, for Soirely's own trail: AuditEntryView shows neither. */
    public const string CASE = 'cancellationCase';

    public const string RECORD = 'cancellationRecord';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private SupportCancellationRepository $supportCancellationRepository,
        private InvoiceRepository $invoiceRepository,
        private CancellationLoader $cancellationLoader,
        private Auditor $auditor,
    ) {
    }

    /** Held to the transaction's end, so two agents never record the same message twice. */
    public function lock(Organisation $organisation): void
    {
        $this->entityManager->getConnection()->executeQuery('SELECT pg_advisory_xact_lock(hashtext(:key))', ['key' => 'support-cancellations:' . $organisation->getId()->toRfc4122()]);
    }

    /** Taken before the cases' own lock, in one order, as a webhook about a payment takes them. */
    public function lockPayments(Organisation $organisation): void
    {
        $connection = $this->entityManager->getConnection();
        // The refs alone: an invoice loaded before the locks would be read back after them with its old amounts.
        $refs = Type\vec(Type\string())->coerce($connection->fetchFirstColumn('SELECT provider_ref FROM invoices WHERE organisation_id = :organisation', ['organisation' => $organisation->getId()->toRfc4122()]));

        foreach (Vec\sort($refs) as $ref) {
            $connection->executeQuery('SELECT pg_advisory_xact_lock(hashtext(:ref))', ['ref' => $ref]);
        }
    }

    /** Saves the cases as the book holds them, with any that open again.
     * @param ?User $staff whose change it is; null for Paddle's
     *
     *  @return list<string> the ids of the cases that opened again */
    public function keep(Organisation $organisation, CancellationBook $book, ?User $staff): array
    {
        $opened = [];

        foreach (CaseReopener::reopening($book) as $case) {
            $reopening = $case->record['closures'][0]['reopened'] ?? null;

            if (null === $reopening) {
                continue;
            }

            if (null === $reopening['by'] && null !== $staff && !Str\starts_with($reopening['why']['code'], 'paddle')) {
                $case = CaseEditor::reopened($case, [...$reopening, 'by' => $staff->getName()]);
            }

            $book = $book->with($case);
            $opened[] = $case->id;
            $this->audit($organisation, $staff, self::REOPENED, $case->id, $book->numberOf($case->invoiceId), $case->record['closures'][0]);
        }

        foreach ($book->cases as $case) {
            $this->save($case);
        }

        $this->entityManager->flush();

        return $opened;
    }

    /** After Paddle ends a plan or answers a refund, inside its webhook's transaction. */
    public function afterPaddle(Organisation $organisation): void
    {
        if (!$this->cancellationLoader->hasCases($organisation)) {
            return;
        }

        $this->lock($organisation);
        $this->keep($organisation, $this->cancellationLoader->of($organisation), null);
    }

    /** @param array<string, mixed>|null $record */
    public function audit(Organisation $organisation, ?User $staff, string $action, ?string $caseId, string $number, ?array $record, ?string $numberBefore = null): void
    {
        $this->auditor->record($action, 'Organisation', $organisation->getId(), null === $staff ? Actor::System : Actor::Agent, $staff?->getId(), $staff?->getName() ?? 'Paddle', [
            'invoice' => [$numberBefore, $number],
            self::CASE => [null, $caseId],
            self::RECORD => [null, $record],
        ]);
    }

    private function save(Cancellation $case): void
    {
        $kept = $this->supportCancellationRepository->find(Uuid::fromString($case->id)) ?? throw new LogicException('A case is created before it is changed.');

        if ($kept->getInvoice()->getId()->toRfc4122() !== $case->invoiceId) {
            $kept->setInvoice($this->invoiceRepository->find(Uuid::fromString($case->invoiceId)) ?? throw new LogicException('A case is only ever on a payment of its organisation.'));
        }

        if (null !== $case->movedTo && null === $kept->getMovedTo()) {
            $kept->setMovedTo($this->supportCancellationRepository->find(Uuid::fromString($case->movedTo)));
        }

        $kept->setRecord($case->record);
    }
}
