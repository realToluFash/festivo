<?php

declare(strict_types=1);

namespace App\Repository;

use App\Enum\AuditType;
use DateTimeImmutable;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Types\Types;
use Psl\Str;
use Symfony\Component\Uid\Uuid;

/** Which of an organisation's entries to read: never older than the 365 days kept, then narrowed by the filters, which combine (sc-611). */
final readonly class AuditFilter
{
    public function __construct(
        public Uuid $organisationId,
        public DateTimeImmutable $since,
        public ?Uuid $person = null,
        public ?AuditType $type = null,
        public ?Uuid $event = null,
        public ?DateTimeImmutable $from = null,
        public ?DateTimeImmutable $until = null,
    ) {
    }

    /** @return array{string, array<string, mixed>, array<string, ArrayParameterType|string>} the condition on `audit_entries a`, its parameters and their types */
    public function condition(): array
    {
        $conditions = ['a.organisation_id = :organisation', 'a.occurred_at >= :since', 'a.action IN (:actions)'];
        $parameters = ['organisation' => $this->organisationId, 'since' => $this->since, 'actions' => AuditType::actions($this->type)];
        $types = ['organisation' => 'uuid', 'since' => Types::DATETIME_IMMUTABLE, 'actions' => ArrayParameterType::STRING];

        if (null !== $this->person) {
            $conditions[] = "a.actor_type = 'user' AND a.actor_id = :person";
            $parameters['person'] = $this->person;
            $types['person'] = 'uuid';
        }

        if (null !== $this->event) {
            $conditions[] = 'a.event_id = :event';
            $parameters['event'] = $this->event;
            $types['event'] = 'uuid';
        }

        if (null !== $this->from) {
            $conditions[] = 'a.occurred_at >= :from';
            $parameters['from'] = $this->from;
            $types['from'] = Types::DATETIME_IMMUTABLE;
        }

        if (null !== $this->until) {
            $conditions[] = 'a.occurred_at < :until';
            $parameters['until'] = $this->until;
            $types['until'] = Types::DATETIME_IMMUTABLE;
        }

        return [Str\join($conditions, ' AND '), $parameters, $types];
    }
}
