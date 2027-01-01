<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\CostCategory;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A template's markup for the whole budget or one category, as BudgetMarkup is an event's (sc-92), kept only when the person saving it could see margin. */
#[ORM\Entity]
#[ORM\Table(name: 'budget_template_markups')]
#[ORM\Index(name: 'idx_budget_template_markup_template', columns: ['template_id'])]
#[ORM\UniqueConstraint(name: 'uniq_budget_template_markup_template', columns: ['template_id'], options: ['where' => '(category IS NULL)'])]
#[ORM\UniqueConstraint(name: 'uniq_budget_template_markup_category', columns: ['template_id', 'category'], options: ['where' => '(category IS NOT NULL)'])]
class BudgetTemplateMarkup
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: BudgetTemplate::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private BudgetTemplate $template;

    /** Null for the whole budget. */
    #[ORM\Column(type: Types::STRING, length: 16, nullable: true, enumType: CostCategory::class)]
    private ?CostCategory $category;

    #[ORM\Column(type: Types::INTEGER)]
    private int $markupTenths;

    public function __construct(BudgetTemplate $template, ?CostCategory $category, int $markupTenths)
    {
        $this->id = Uuid::v7();
        $this->template = $template;
        $this->category = $category;
        $this->markupTenths = $markupTenths;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getTemplate(): BudgetTemplate
    {
        return $this->template;
    }

    public function getCategory(): ?CostCategory
    {
        return $this->category;
    }

    public function getMarkupTenths(): int
    {
        return $this->markupTenths;
    }
}
