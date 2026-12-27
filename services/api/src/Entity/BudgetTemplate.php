<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use App\Enum\EventType;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A budget's costs and rates, saved to start the next one from (sc-96): never a quantity, and never linked back, so editing an event made from it changes nothing here and the reverse. Its name is unique in the organisation ignoring case, by the migration's index on lower(name). */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'budget_templates')]
#[ORM\Index(name: 'idx_budget_template_organisation', columns: ['organisation_id'])]
class BudgetTemplate
{
    use Timestampable;

    public const int NAME_MAXIMUM = 80;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Organisation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Organisation $organisation;

    #[ORM\Column(type: Types::STRING, length: 320)]
    private string $name;

    /** The type of the event it was saved from, so Start from lists it with events of that type. */
    #[ORM\Column(type: Types::STRING, length: 20, enumType: EventType::class)]
    private EventType $type;

    #[ORM\Column(type: Types::STRING, length: 3)]
    private string $currency;

    /** Recorded from sc-2016 on; null for one saved before, so only an Owner or Admin may change it. */
    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $savedBy;

    public function __construct(Organisation $organisation, string $name, EventType $type, string $currency, ?User $savedBy)
    {
        $this->id = Uuid::v7();
        $this->organisation = $organisation;
        $this->name = $name;
        $this->type = $type;
        $this->currency = $currency;
        $this->savedBy = $savedBy;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getOrganisation(): Organisation
    {
        return $this->organisation;
    }

    public function getName(): string
    {
        return $this->name;
    }

    public function rename(string $name): void
    {
        $this->name = $name;
    }

    public function wasSavedBy(User $user): bool
    {
        return null !== $this->savedBy && $this->savedBy->getId()->equals($user->getId());
    }

    public function getType(): EventType
    {
        return $this->type;
    }

    public function getCurrency(): string
    {
        return $this->currency;
    }
}
