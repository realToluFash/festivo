<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

use App\Entity\BudgetTemplate;
use App\Entity\Event;
use App\Enum\EventType;

/** An earlier event's budget, or a saved template, that a new budget can start from (sc-96). */
final readonly class BudgetSource
{
    public const string EVENT = 'event';

    public const string TEMPLATE = 'template';

    public function __construct(
        public string $kind,
        public string $id,
        public string $name,
        public EventType $type,
        public string $currency,
        public int $costs,
        public ?Event $event = null,
        public ?BudgetTemplate $template = null,
    ) {
    }

    public static function ofEvent(Event $event, int $costs): self
    {
        return new self(self::EVENT, $event->getId()->toRfc4122(), $event->getName(), $event->getType(), $event->getCurrency(), $costs, event: $event);
    }

    public static function ofTemplate(BudgetTemplate $template, int $costs): self
    {
        return new self(self::TEMPLATE, $template->getId()->toRfc4122(), $template->getName(), $template->getType(), $template->getCurrency(), $costs, template: $template);
    }
}
