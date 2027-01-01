<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** Some of the entries an audit log export counted, newest first, kept only until its file is ready or has failed (sc-211662). Written by `AuditExportRepository` alone. */
#[ORM\Entity]
#[ORM\Table(name: 'audit_export_pages')]
class AuditExportPage
{
    #[ORM\Id]
    #[ORM\ManyToOne(targetEntity: AuditExport::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE', deferrable: true)]
    private AuditExport $export;

    #[ORM\Id]
    #[ORM\Column(type: Types::INTEGER)]
    private int $page;

    /** @var list<string> */
    #[ORM\Column(type: Types::JSON, options: ['jsonb' => true])]
    private array $entryIds;

    /** @param list<string> $entryIds */
    public function __construct(AuditExport $export, int $page, array $entryIds)
    {
        $this->export = $export;
        $this->page = $page;
        $this->entryIds = $entryIds;
    }

    public function getExport(): AuditExport
    {
        return $this->export;
    }

    public function getPage(): int
    {
        return $this->page;
    }

    /** @return list<string> */
    public function getEntryIds(): array
    {
        return $this->entryIds;
    }
}
