<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use App\Enum\CostCategory;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** The organiser's own ceiling on an event's spending (sc-90): for the whole event with no category, or for one of the nine. It holds the event's currency while it exists, at 0 too. */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'budget_ceilings')]
#[ORM\Index(name: 'idx_budget_ceiling_event', columns: ['event_id'])]
#[ORM\UniqueConstraint(name: 'uniq_budget_ceiling_whole', columns: ['event_id'], options: ['where' => '(category IS NULL)'])]
#[ORM\UniqueConstraint(name: 'uniq_budget_ceiling_category', columns: ['event_id', 'category'], options: ['where' => '(category IS NOT NULL)'])]
class BudgetCeiling
{
    use Timestampable;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    /** Null for the whole event. */
    #[ORM\Column(type: Types::STRING, length: 16, nullable: true, enumType: CostCategory::class)]
    private ?CostCategory $category;

    /** In the event currency's minor unit. */
    #[ORM\Column(type: Types::BIGINT)]
    private string $amountMinor;

    public function __construct(Event $event, ?CostCategory $category, int $amountMinor)
    {
        $this->id = Uuid::v7();
        $this->event = $event;
        $this->category = $category;
        $this->amountMinor = (string) $amountMinor;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getCategory(): ?CostCategory
    {
        return $this->category;
    }

    public function getAmountMinor(): int
    {
        return (int) $this->amountMinor;
    }

    public function setAmountMinor(int $amountMinor): void
    {
        $this->amountMinor = (string) $amountMinor;
    }
}
