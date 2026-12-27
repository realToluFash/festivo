<?php

declare(strict_types=1);

namespace App\Domain\Billing\Cancellation;

/** One case as recorded; its record is what the database keeps as JSON.
 *  @phpstan-import-type Record from CancellationBook */
final readonly class Cancellation
{
    /** @param Record $record */
    public function __construct(
        public string $id,
        public string $invoiceId,
        public ?string $movedTo,
        public array $record,
    ) {
    }

    /** @param Record $record */
    public function recording(array $record): self
    {
        return new self($this->id, $this->invoiceId, $this->movedTo, $record);
    }
}
