<?php

declare(strict_types=1);

namespace App\Audit;

use App\Entity\BudgetLine;
use App\Entity\BudgetMarkup;
use App\Entity\Dish;
use App\Entity\DoorCode;
use App\Entity\Enquiry;
use App\Entity\Event;
use App\Entity\EventPerson;
use App\Entity\Guest;
use App\Entity\GuestGroup;
use App\Entity\Invitation;
use App\Entity\Membership;
use App\Entity\MenuCourse;
use App\Entity\MenuDish;
use App\Entity\MenuDishChoice;
use App\Entity\MenuDishVariant;
use App\Entity\Organisation;
use App\Entity\OwnerClaim;
use App\Entity\Payer;
use App\Entity\Quote;
use App\Entity\ScheduledPayment;
use App\Entity\ScheduleItem;
use App\Entity\SeatingFeature;
use App\Entity\SeatingPlan;
use App\Entity\SeatingRow;
use App\Entity\SeatingSeat;
use App\Entity\SeatingSection;
use App\Entity\SeatingTable;
use App\Entity\StaffJob;
use App\Entity\StaffMember;
use App\Entity\StaffRate;
use App\Entity\StaffShift;
use App\Entity\StaffStation;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Str;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

/** Read when an entry is recorded, so the log still finds an entry whose subject is deleted later. */
final readonly class AuditScopes
{
    public function __construct(
        private EntityManagerInterface $entityManager,
    ) {
    }

    public function of(string $subjectType, Uuid $subjectId): AuditScope
    {
        return match ($subjectType) {
            'Organisation' => $this->organisation($subjectId),
            'Membership' => $this->membership($subjectId),
            'Invitation' => $this->invitation($subjectId),
            'OwnerClaim' => $this->ownerClaim($subjectId),
            'Event' => $this->event($subjectId),
            'EventPerson' => $this->eventPerson($subjectId),
            'DoorCode' => $this->doorCode($subjectId),
            'Dish' => $this->dish($subjectId),
            'Enquiry' => $this->enquiry($subjectId),
            default => $this->inAnEvent($subjectType, $subjectId),
        };
    }

    private function organisation(Uuid $id): AuditScope
    {
        $organisation = $this->managed(Organisation::class, $id);

        if ($organisation instanceof Organisation) {
            return new AuditScope($id, target: $organisation->getName());
        }

        $row = $this->row('SELECT name FROM organisations WHERE id = :id', $id);

        return new AuditScope($id, target: null === $row ? null : $row['name']);
    }

    private function membership(Uuid $id): AuditScope
    {
        $membership = $this->managed(Membership::class, $id);

        if ($membership instanceof Membership) {
            return new AuditScope($membership->getOrganisation()->getId(), target: $membership->getUser()->getName());
        }

        return $this->scoped('SELECT m.organisation_id, u.name FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.id = :id', $id);
    }

    /** Named by its id alone: the client's name is erased with the enquiry (sc-31235), and the trail outlives it. */
    private function enquiry(Uuid $id): AuditScope
    {
        $enquiry = $this->managed(Enquiry::class, $id);

        if ($enquiry instanceof Enquiry) {
            return new AuditScope($enquiry->getOrganisation()->getId(), target: $id->toRfc4122());
        }

        return $this->scoped('SELECT organisation_id, id::text AS name FROM enquiries WHERE id = :id', $id);
    }

    private function invitation(Uuid $id): AuditScope
    {
        $invitation = $this->managed(Invitation::class, $id);

        if ($invitation instanceof Invitation) {
            return new AuditScope($invitation->getOrganisation()?->getId(), target: $invitation->getEmail());
        }

        return $this->scoped('SELECT organisation_id, email AS name FROM invitations WHERE id = :id', $id);
    }

    private function ownerClaim(Uuid $id): AuditScope
    {
        $claim = $this->managed(OwnerClaim::class, $id);

        if ($claim instanceof OwnerClaim) {
            return new AuditScope($claim->getOrganisation()->getId(), target: $claim->getClaimant()?->getName());
        }

        return $this->scoped('SELECT c.organisation_id, u.name FROM owner_claims c LEFT JOIN users u ON u.id = c.claimant_id WHERE c.id = :id', $id);
    }

    private function event(Uuid $id): AuditScope
    {
        $event = $this->managed(Event::class, $id);

        if ($event instanceof Event) {
            return new AuditScope($event->getOrganisation()->getId(), $id, $event->getName(), $event->getName());
        }

        $row = $this->row('SELECT organisation_id, name FROM events WHERE id = :id', $id);

        return null === $row ? new AuditScope(eventId: $id) : new AuditScope(self::uuid($row['organisation_id']), $id, $row['name'], $row['name']);
    }

    private function eventPerson(Uuid $id): AuditScope
    {
        $person = $this->managed(EventPerson::class, $id);

        if ($person instanceof EventPerson) {
            $event = $person->getEvent();

            return new AuditScope($event->getOrganisation()->getId(), $event->getId(), $event->getName(), $person->getUser()?->getName() ?? $person->getAddress());
        }

        $row = $this->row('SELECT e.organisation_id, e.id AS event_id, e.name AS event_name, COALESCE(u.name, p.address) AS name FROM event_people p JOIN events e ON e.id = p.event_id LEFT JOIN users u ON u.id = p.user_id WHERE p.id = :id', $id);

        return null === $row ? new AuditScope() : new AuditScope(self::uuid($row['organisation_id']), self::uuid($row['event_id']), $row['event_name'], $row['name']);
    }

    private function doorCode(Uuid $id): AuditScope
    {
        $code = $this->managed(DoorCode::class, $id);

        if ($code instanceof DoorCode) {
            $event = $code->getEvent();

            return new AuditScope($event->getOrganisation()->getId(), $event->getId(), $event->getName(), $code->getCode());
        }

        $row = $this->row('SELECT e.organisation_id, e.id AS event_id, e.name AS event_name, c.code AS name FROM door_codes c JOIN events e ON e.id = c.event_id WHERE c.id = :id', $id);

        return null === $row ? new AuditScope() : new AuditScope(self::uuid($row['organisation_id']), self::uuid($row['event_id']), $row['event_name'], $row['name']);
    }

    /** What an event's guests, menu, seating, schedule, staff and budget are recorded against, each found through the table that holds it and the event that table reaches (sc-71986). A guest's name is never recorded, so none outlives the guest (sc-1468): the log reads it while the guest is there. */
    private const array EVENT_OF = [
        'Guest' => ['guests s', 's.event_id', 'NULL'],
        'GuestGroup' => ['guest_groups s', 's.event_id', 's.name'],
        'ScheduleItem' => ['schedule_items s', 's.event_id', 's.title'],
        'SeatingPlan' => ['seating_plans s', 's.event_id', 's.room_name'],
        'SeatingSection' => ['seating_sections s JOIN seating_plans p ON p.id = s.plan_id', 'p.event_id', 's.name'],
        'SeatingTable' => ['seating_tables s JOIN seating_plans p ON p.id = s.plan_id', 'p.event_id', 's.name'],
        'SeatingRow' => ['seating_rows s JOIN seating_plans p ON p.id = s.plan_id', 'p.event_id', 's.label'],
        'SeatingSeat' => ['seating_seats s JOIN seating_plans p ON p.id = s.plan_id', 'p.event_id', 's.name'],
        'SeatingFeature' => ['seating_features s JOIN seating_plans p ON p.id = s.plan_id', 'p.event_id', 's.name'],
        'BudgetLine' => ['budget_lines s', 's.event_id', 's.label'],
        'BudgetMarkup' => ['budget_markups s', 's.event_id', 'NULL'],
        'Payer' => ['payers s', 's.event_id', 's.name'],
        'Quote' => ['quotes s JOIN vendor_engagements v ON v.id = s.engagement_id', 'v.event_id', 'NULL'],
        'ScheduledPayment' => ['scheduled_payments s JOIN vendor_engagements v ON v.id = s.engagement_id', 'v.event_id', 'NULL'],
        'StaffMember' => ['staff_members s', 's.event_id', 's.full_name'],
        'StaffStation' => ['staff_stations s', 's.event_id', 's.name'],
        'StaffJob' => ['staff_jobs s', 's.event_id', 's.name'],
        'StaffShift' => ['staff_shifts s JOIN staff_jobs j ON j.id = s.job_id', 'j.event_id', 'NULL'],
        'StaffRate' => ['staff_rates s', 's.event_id', 'NULL'],
        'MenuCourse' => ['menu_courses s', 's.event_id', 's.name'],
        'MenuDish' => ['menu_dishes s JOIN menu_courses c ON c.id = s.course_id', 'c.event_id', 's.name'],
        'MenuDishVariant' => ['menu_dish_variants s JOIN menu_dishes d ON d.id = s.dish_id JOIN menu_courses c ON c.id = d.course_id', 'c.event_id', 's.name'],
        'MenuDishChoice' => ['menu_dish_choices s JOIN menu_dishes d ON d.id = s.dish_id JOIN menu_courses c ON c.id = d.course_id', 'c.event_id', 'NULL'],
    ];

    /** The entity each of EVENT_OF's subjects is. */
    private const array SUBJECTS = [
        'Guest' => Guest::class,
        'GuestGroup' => GuestGroup::class,
        'ScheduleItem' => ScheduleItem::class,
        'SeatingPlan' => SeatingPlan::class,
        'SeatingSection' => SeatingSection::class,
        'SeatingTable' => SeatingTable::class,
        'SeatingRow' => SeatingRow::class,
        'SeatingSeat' => SeatingSeat::class,
        'SeatingFeature' => SeatingFeature::class,
        'BudgetLine' => BudgetLine::class,
        'BudgetMarkup' => BudgetMarkup::class,
        'Payer' => Payer::class,
        'Quote' => Quote::class,
        'ScheduledPayment' => ScheduledPayment::class,
        'StaffMember' => StaffMember::class,
        'StaffStation' => StaffStation::class,
        'StaffJob' => StaffJob::class,
        'StaffShift' => StaffShift::class,
        'StaffRate' => StaffRate::class,
        'MenuCourse' => MenuCourse::class,
        'MenuDish' => MenuDish::class,
        'MenuDishVariant' => MenuDishVariant::class,
        'MenuDishChoice' => MenuDishChoice::class,
    ];

    /** An organisation's own dish belongs to no event. */
    private function dish(Uuid $id): AuditScope
    {
        $dish = $this->managed(Dish::class, $id);

        if ($dish instanceof Dish) {
            return new AuditScope($dish->getOrganisation()->getId(), target: $dish->getName());
        }

        $row = $this->row('SELECT organisation_id, name FROM dishes WHERE id = :id', $id);

        return null === $row ? new AuditScope() : new AuditScope(self::uuid($row['organisation_id']), target: $row['name']);
    }

    /** Found in this request's unit of work first, since a subject recorded as added is not yet in its table. */
    private function inAnEvent(string $subjectType, Uuid $id): AuditScope
    {
        if (!isset(self::EVENT_OF[$subjectType], self::SUBJECTS[$subjectType])) {
            return new AuditScope();
        }

        $subject = $this->managed(self::SUBJECTS[$subjectType], $id);
        $event = null === $subject ? null : self::eventOf($subject);

        if (null !== $subject && null !== $event) {
            return new AuditScope($event->getOrganisation()->getId(), $event->getId(), $event->getName(), self::nameOf($subject));
        }

        [$from, $eventColumn, $name] = self::EVENT_OF[$subjectType];
        $row = $this->row(Str\format('SELECT e.organisation_id, e.id AS event_id, e.name AS event_name, %s AS name FROM %s JOIN events e ON e.id = %s WHERE s.id = :id', $name, $from, $eventColumn), $id);

        return null === $row ? new AuditScope() : new AuditScope(self::uuid($row['organisation_id']), self::uuid($row['event_id']), $row['event_name'], $row['name']);
    }

    private static function eventOf(object $subject): ?Event
    {
        return match (true) {
            $subject instanceof Guest, $subject instanceof GuestGroup, $subject instanceof ScheduleItem, $subject instanceof SeatingPlan,
            $subject instanceof BudgetLine, $subject instanceof BudgetMarkup, $subject instanceof Payer, $subject instanceof StaffRate, $subject instanceof StaffMember, $subject instanceof StaffStation,
            $subject instanceof StaffJob, $subject instanceof MenuCourse => $subject->getEvent(),
            $subject instanceof SeatingSection, $subject instanceof SeatingTable, $subject instanceof SeatingRow, $subject instanceof SeatingSeat,
            $subject instanceof SeatingFeature => $subject->getPlan()->getEvent(),
            $subject instanceof Quote, $subject instanceof ScheduledPayment => $subject->getEngagement()->getEvent(),
            $subject instanceof StaffShift => $subject->getJob()->getEvent(),
            $subject instanceof MenuDish => $subject->getCourse()->getEvent(),
            $subject instanceof MenuDishVariant, $subject instanceof MenuDishChoice => $subject->getDish()->getCourse()->getEvent(),
            default => null,
        };
    }

    /** The name EVENT_OF reads from the table, for a subject not yet in it. */
    private static function nameOf(object $subject): ?string
    {
        return match (true) {
            $subject instanceof StaffMember => $subject->getFullName(),
            $subject instanceof ScheduleItem => $subject->getTitle(),
            $subject instanceof SeatingPlan => $subject->getRoomName(),
            $subject instanceof SeatingRow, $subject instanceof BudgetLine => $subject->getLabel(),
            $subject instanceof GuestGroup, $subject instanceof SeatingSection, $subject instanceof SeatingTable, $subject instanceof SeatingSeat,
            $subject instanceof SeatingFeature, $subject instanceof StaffStation, $subject instanceof StaffJob, $subject instanceof MenuCourse,
            $subject instanceof MenuDish, $subject instanceof MenuDishVariant, $subject instanceof Payer => $subject->getName(),
            default => null,
        };
    }

    /** @param class-string $class */
    private function managed(string $class, Uuid $id): ?object
    {
        $found = $this->entityManager->getUnitOfWork()->tryGetById($id, $class);

        return \is_object($found) ? $found : null;
    }

    private function scoped(string $sql, Uuid $id): AuditScope
    {
        $row = $this->row($sql, $id);

        return null === $row || null === $row['organisation_id'] ? new AuditScope() : new AuditScope(Uuid::fromString($row['organisation_id']), target: $row['name']);
    }

    private static function uuid(?string $id): ?Uuid
    {
        return null === $id ? null : Uuid::fromString($id);
    }

    /** @return ?array<string, ?string> read past the soft-delete filter, for a subject deleted in this same request */
    private function row(string $sql, Uuid $id): ?array
    {
        $row = $this->entityManager->getConnection()->fetchAssociative($sql, ['id' => $id->toRfc4122()]);

        return false === $row ? null : Type\dict(Type\string(), Type\nullable(Type\string()))->coerce($row);
    }
}
