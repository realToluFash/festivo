<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\CostBasis;
use App\Enum\CostCategory;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** One cost of a template, at the rate it was saved with in the template's currency; the charge is kept only when the person saving it could see margin (sc-92). */
#[ORM\Entity]
#[ORM\Table(name: 'budget_template_lines')]
#[ORM\Index(name: 'idx_budget_template_line_template', columns: ['template_id'])]
class BudgetTemplateLine
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: BudgetTemplate::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private BudgetTemplate $template;

    #[ORM\Column(type: Types::STRING, length: 400)]
    private string $label;

    #[ORM\Column(type: Types::STRING, length: 16, enumType: CostCategory::class)]
    private CostCategory $category;

    #[ORM\Column(type: Types::STRING, length: 16, enumType: CostBasis::class)]
    private CostBasis $basis;

    /** Null on a staff-time line, as on BudgetLine. */
    #[ORM\Column(type: Types::BIGINT, nullable: true)]
    private ?string $priceMinor;

    #[ORM\Column(type: Types::INTEGER, nullable: true)]
    private ?int $markupTenths;

    #[ORM\Column(type: Types::BIGINT, nullable: true)]
    private ?string $clientPriceMinor;

    public function __construct(BudgetTemplate $template, string $label, CostCategory $category, CostBasis $basis, ?int $priceMinor, ?int $markupTenths, ?int $clientPriceMinor)
    {
        $this->id = Uuid::v7();
        $this->template = $template;
        $this->label = $label;
        $this->category = $category;
        $this->basis = $basis;
        $this->priceMinor = null === $priceMinor ? null : (string) $priceMinor;
        $this->markupTenths = $markupTenths;
        $this->clientPriceMinor = null === $clientPriceMinor ? null : (string) $clientPriceMinor;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getTemplate(): BudgetTemplate
    {
        return $this->template;
    }

    public function getLabel(): string
    {
        return $this->label;
    }

    public function getCategory(): CostCategory
    {
        return $this->category;
    }

    public function getBasis(): CostBasis
    {
        return $this->basis;
    }

    public function getPriceMinor(): ?int
    {
        return null === $this->priceMinor ? null : (int) $this->priceMinor;
    }

    public function getMarkupTenths(): ?int
    {
        return $this->markupTenths;
    }

    public function getClientPriceMinor(): ?int
    {
        return null === $this->clientPriceMinor ? null : (int) $this->clientPriceMinor;
    }
}
