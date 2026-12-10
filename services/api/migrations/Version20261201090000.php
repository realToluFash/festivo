<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261201090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Entries sc-73 recorded about an event\'s guests, menu, seating, schedule, staff and budget before they were scoped to an organisation and event find theirs (sc-71986); one whose event is gone for good stays unscoped and shows in no log.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240)
            FROM   guests s
            JOIN   events e ON e.id = s.event_id
            WHERE  a.subject_type = 'Guest' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240), target = COALESCE(a.target, s.name)
            FROM   guest_groups s
            JOIN   events e ON e.id = s.event_id
            WHERE  a.subject_type = 'GuestGroup' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240), target = COALESCE(a.target, s.title)
            FROM   schedule_items s
            JOIN   events e ON e.id = s.event_id
            WHERE  a.subject_type = 'ScheduleItem' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240), target = COALESCE(a.target, s.room_name)
            FROM   seating_plans s
            JOIN   events e ON e.id = s.event_id
            WHERE  a.subject_type = 'SeatingPlan' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240), target = COALESCE(a.target, s.name)
            FROM   seating_sections s JOIN seating_plans p ON p.id = s.plan_id
            JOIN   events e ON e.id = p.event_id
            WHERE  a.subject_type = 'SeatingSection' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240), target = COALESCE(a.target, s.name)
            FROM   seating_tables s JOIN seating_plans p ON p.id = s.plan_id
            JOIN   events e ON e.id = p.event_id
            WHERE  a.subject_type = 'SeatingTable' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240), target = COALESCE(a.target, s.label)
            FROM   seating_rows s JOIN seating_plans p ON p.id = s.plan_id
            JOIN   events e ON e.id = p.event_id
            WHERE  a.subject_type = 'SeatingRow' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240), target = COALESCE(a.target, s.name)
            FROM   seating_seats s JOIN seating_plans p ON p.id = s.plan_id
            JOIN   events e ON e.id = p.event_id
            WHERE  a.subject_type = 'SeatingSeat' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240), target = COALESCE(a.target, s.name)
            FROM   seating_features s JOIN seating_plans p ON p.id = s.plan_id
            JOIN   events e ON e.id = p.event_id
            WHERE  a.subject_type = 'SeatingFeature' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240), target = COALESCE(a.target, s.label)
            FROM   budget_lines s
            JOIN   events e ON e.id = s.event_id
            WHERE  a.subject_type = 'BudgetLine' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240)
            FROM   budget_markups s
            JOIN   events e ON e.id = s.event_id
            WHERE  a.subject_type = 'BudgetMarkup' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240), target = COALESCE(a.target, s.name)
            FROM   payers s
            JOIN   events e ON e.id = s.event_id
            WHERE  a.subject_type = 'Payer' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240)
            FROM   quotes s JOIN vendor_engagements v ON v.id = s.engagement_id
            JOIN   events e ON e.id = v.event_id
            WHERE  a.subject_type = 'Quote' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240)
            FROM   scheduled_payments s JOIN vendor_engagements v ON v.id = s.engagement_id
            JOIN   events e ON e.id = v.event_id
            WHERE  a.subject_type = 'ScheduledPayment' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240), target = COALESCE(a.target, s.full_name)
            FROM   staff_members s
            JOIN   events e ON e.id = s.event_id
            WHERE  a.subject_type = 'StaffMember' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240), target = COALESCE(a.target, s.name)
            FROM   staff_stations s
            JOIN   events e ON e.id = s.event_id
            WHERE  a.subject_type = 'StaffStation' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240), target = COALESCE(a.target, s.name)
            FROM   staff_jobs s
            JOIN   events e ON e.id = s.event_id
            WHERE  a.subject_type = 'StaffJob' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240)
            FROM   staff_shifts s JOIN staff_jobs j ON j.id = s.job_id
            JOIN   events e ON e.id = j.event_id
            WHERE  a.subject_type = 'StaffShift' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240)
            FROM   staff_rates s
            JOIN   events e ON e.id = s.event_id
            WHERE  a.subject_type = 'StaffRate' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240), target = COALESCE(a.target, s.name)
            FROM   menu_courses s
            JOIN   events e ON e.id = s.event_id
            WHERE  a.subject_type = 'MenuCourse' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240), target = COALESCE(a.target, s.name)
            FROM   menu_dishes s JOIN menu_courses c ON c.id = s.course_id
            JOIN   events e ON e.id = c.event_id
            WHERE  a.subject_type = 'MenuDish' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240), target = COALESCE(a.target, s.name)
            FROM   menu_dish_variants s JOIN menu_dishes d ON d.id = s.dish_id JOIN menu_courses c ON c.id = d.course_id
            JOIN   events e ON e.id = c.event_id
            WHERE  a.subject_type = 'MenuDishVariant' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = e.organisation_id, event_id = e.id, event_name = left(e.name, 240)
            FROM   menu_dish_choices s JOIN menu_dishes d ON d.id = s.dish_id JOIN menu_courses c ON c.id = d.course_id
            JOIN   events e ON e.id = c.event_id
            WHERE  a.subject_type = 'MenuDishChoice' AND a.subject_id = s.id AND a.organisation_id IS NULL
            SQL);

        $this->addSql(<<<'SQL'
            UPDATE audit_entries a
            SET    organisation_id = d.organisation_id, target = d.name
            FROM   dishes d
            WHERE  a.subject_type = 'Dish' AND a.subject_id = d.id AND a.organisation_id IS NULL
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->throwIrreversibleMigrationException('Which entries were found later is not kept.');
    }
}
