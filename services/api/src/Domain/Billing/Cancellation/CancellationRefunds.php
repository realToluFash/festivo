<?php

declare(strict_types=1);

namespace App\Domain\Billing\Cancellation;

use App\Entity\Invoice;
use App\Entity\SupportCancellation;
use App\Repository\SupportCancellationRepository;
use Symfony\Component\Uid\Uuid;

/** Which cancellation a refund of a payment may be for: the open one that shows its balance. */
final readonly class CancellationRefunds
{
    public function __construct(
        private CancellationLoader $cancellationLoader,
        private SupportCancellationRepository $supportCancellationRepository,
    ) {
    }

    public function caseFor(Invoice $invoice): ?SupportCancellation
    {
        $organisation = $invoice->getOrganisation();

        if (null === $organisation || !$this->cancellationLoader->hasCases($organisation)) {
            return null;
        }

        $id = self::idIn($this->cancellationLoader->of($organisation), $invoice->getId()->toRfc4122());

        return null === $id ? null : $this->supportCancellationRepository->find(Uuid::fromString($id));
    }

    /** Each read from the organisation it bills, as `caseFor` reads it: one billing account can pay for several.
     * @param list<Invoice> $invoices
     *
     *  @return array<string, string> the case each may be for, by invoice */
    public function idsOn(array $invoices): array
    {
        $books = [];
        $ids = [];

        foreach ($invoices as $invoice) {
            $organisation = $invoice->getOrganisation();

            if (null === $organisation) {
                continue;
            }

            $of = $organisation->getId()->toRfc4122();
            $books[$of] ??= $this->cancellationLoader->of($organisation);
            $invoiceId = $invoice->getId()->toRfc4122();
            $id = self::idIn($books[$of], $invoiceId);

            if (null !== $id) {
                $ids[$invoiceId] = $id;
            }
        }

        return $ids;
    }

    private static function idIn(CancellationBook $book, string $invoiceId): ?string
    {
        $case = isset($book->purchases[$invoiceId]) ? $book->holderOf($invoiceId) : null;

        return null !== $case && $book->isOpen($case) ? $case->id : null;
    }
}
