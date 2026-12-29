<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A consumer's immediate cancellation of one plan payment, as support records and follows it (sc-202823). It holds references to messages and evidence, never their words. */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'support_cancellations')]
#[ORM\Index(name: 'idx_support_cancellation_organisation', columns: ['organisation_id', 'created_at'])]
#[ORM\UniqueConstraint(name: 'uniq_support_cancellation_invoice', columns: ['invoice_id'], options: ['where' => '(moved_to_id IS NULL)'])]
class SupportCancellation
{
    use Timestampable;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    /** The case that handles its messages since the purchase was corrected; this one is then history. */
    #[ORM\ManyToOne(targetEntity: self::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
    private ?SupportCancellation $movedTo = null;

    /** @param array<string, mixed> $record the shape CancellationBook names Record */
    public function __construct(
        #[ORM\ManyToOne(targetEntity: Organisation::class)]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private Organisation $organisation,
        #[ORM\ManyToOne(targetEntity: Invoice::class)]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private Invoice $invoice,
        #[ORM\Column(type: Types::JSON, options: ['jsonb' => true])]
        private array $record,
    ) {
        $this->id = Uuid::v7();
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getOrganisation(): Organisation
    {
        return $this->organisation;
    }

    public function getInvoice(): Invoice
    {
        return $this->invoice;
    }

    public function setInvoice(Invoice $invoice): void
    {
        $this->invoice = $invoice;
    }

    public function getMovedTo(): ?self
    {
        return $this->movedTo;
    }

    public function setMovedTo(?self $movedTo): void
    {
        $this->movedTo = $movedTo;
    }

    /** @return array<string, mixed> */
    public function getRecord(): array
    {
        return $this->record;
    }

    /** @param array<string, mixed> $record */
    public function setRecord(array $record): void
    {
        $this->record = $record;
    }
}
