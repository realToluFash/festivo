<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261225120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps shared work when the account of whoever did it is deleted, and links the names that had no account beside them (sc-206806).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guest_requests DROP CONSTRAINT fk_guest_requests_raised_by');
        $this->addSql('ALTER TABLE guest_requests ALTER raised_by_id DROP NOT NULL');
        $this->addSql('ALTER TABLE guest_requests ADD CONSTRAINT fk_guest_requests_raised_by FOREIGN KEY (raised_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');

        $this->addSql('ALTER TABLE service_trays DROP CONSTRAINT fk_dcd077cce9f3d07e');
        $this->addSql('ALTER TABLE service_trays ALTER waiter_id DROP NOT NULL');
        $this->addSql('ALTER TABLE service_trays ADD CONSTRAINT fk_dcd077cce9f3d07e FOREIGN KEY (waiter_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');

        $this->addSql('ALTER TABLE service_steps DROP CONSTRAINT fk_9d50e795aae72004');
        $this->addSql('ALTER TABLE service_steps ALTER by_id DROP NOT NULL');
        $this->addSql('ALTER TABLE service_steps ADD CONSTRAINT fk_9d50e795aae72004 FOREIGN KEY (by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');

        $this->addSql('ALTER TABLE door_code_redemptions DROP CONSTRAINT fk_17ca68e8a76ed395');
        $this->addSql('ALTER TABLE door_code_redemptions ALTER user_id DROP NOT NULL');
        $this->addSql('ALTER TABLE door_code_redemptions ADD CONSTRAINT fk_17ca68e8a76ed395 FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');

        $this->addSql('ALTER TABLE owner_claims DROP CONSTRAINT fk_1b593fe09f409843');
        $this->addSql('ALTER TABLE owner_claims ALTER claimant_id DROP NOT NULL');
        $this->addSql('ALTER TABLE owner_claims ADD CONSTRAINT fk_1b593fe09f409843 FOREIGN KEY (claimant_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');

        $this->addSql('ALTER TABLE guest_data_exports DROP CONSTRAINT fk_8b1495064f7a72e4');
        $this->addSql('ALTER TABLE guest_data_exports ALTER asked_by_id DROP NOT NULL');
        $this->addSql('ALTER TABLE guest_data_exports ADD CONSTRAINT fk_8b1495064f7a72e4 FOREIGN KEY (asked_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');

        $this->addSql('ALTER TABLE seat_proposals ADD proposed_by_id UUID DEFAULT NULL');
        $this->addSql('ALTER TABLE guest_messages ADD changed_by_id UUID DEFAULT NULL');
        $this->addSql('ALTER TABLE guests ADD reply_recorded_by_id UUID DEFAULT NULL');
        $this->addSql('ALTER TABLE guests ADD replies_reopened_by_id UUID DEFAULT NULL');

        $this->addSql(<<<'SQL'
            UPDATE seat_proposals t
            SET    proposed_by_id = found.user_id
            FROM (
                SELECT m.organisation_id, u.name, (ARRAY_AGG(DISTINCT u.id))[1] AS user_id
                FROM memberships m
                JOIN users u ON u.id = m.user_id
                GROUP BY m.organisation_id, u.name
                HAVING COUNT(DISTINCT u.id) = 1
            ) found
            JOIN events e ON e.organisation_id = found.organisation_id
            WHERE e.id = t.event_id
              AND t.proposed_by_name = found.name
            SQL);
        $this->addSql('CREATE INDEX idx_seat_proposal_proposed_by ON seat_proposals (proposed_by_id) WHERE proposed_by_id IS NOT NULL');

        $this->addSql(<<<'SQL'
            UPDATE guest_messages t
            SET    changed_by_id = found.user_id
            FROM (
                SELECT m.organisation_id, u.name, (ARRAY_AGG(DISTINCT u.id))[1] AS user_id
                FROM memberships m
                JOIN users u ON u.id = m.user_id
                GROUP BY m.organisation_id, u.name
                HAVING COUNT(DISTINCT u.id) = 1
            ) found
            JOIN events e ON e.organisation_id = found.organisation_id
            WHERE e.id = t.event_id
              AND t.changed_by_name = found.name
            SQL);
        $this->addSql('CREATE INDEX idx_guest_message_changed_by ON guest_messages (changed_by_id) WHERE changed_by_id IS NOT NULL');

        $this->addSql(<<<'SQL'
            UPDATE guests t
            SET    reply_recorded_by_id = found.user_id
            FROM (
                SELECT m.organisation_id, u.name, (ARRAY_AGG(DISTINCT u.id))[1] AS user_id
                FROM memberships m
                JOIN users u ON u.id = m.user_id
                GROUP BY m.organisation_id, u.name
                HAVING COUNT(DISTINCT u.id) = 1
            ) found
            JOIN events e ON e.organisation_id = found.organisation_id
            WHERE e.id = t.event_id
              AND t.reply_recorded_by = found.name
            SQL);
        $this->addSql('CREATE INDEX idx_guest_reply_recorded_by ON guests (reply_recorded_by_id) WHERE reply_recorded_by_id IS NOT NULL');

        $this->addSql(<<<'SQL'
            UPDATE guests t
            SET    replies_reopened_by_id = found.user_id
            FROM (
                SELECT m.organisation_id, u.name, (ARRAY_AGG(DISTINCT u.id))[1] AS user_id
                FROM memberships m
                JOIN users u ON u.id = m.user_id
                GROUP BY m.organisation_id, u.name
                HAVING COUNT(DISTINCT u.id) = 1
            ) found
            JOIN events e ON e.organisation_id = found.organisation_id
            WHERE e.id = t.event_id
              AND t.replies_reopened_by = found.name
            SQL);
        $this->addSql('CREATE INDEX idx_guest_replies_reopened_by ON guests (replies_reopened_by_id) WHERE replies_reopened_by_id IS NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guests DROP replies_reopened_by_id');
        $this->addSql('ALTER TABLE guests DROP reply_recorded_by_id');
        $this->addSql('ALTER TABLE guest_messages DROP changed_by_id');
        $this->addSql('ALTER TABLE seat_proposals DROP proposed_by_id');

        $this->addSql('DELETE FROM guest_requests WHERE raised_by_id IS NULL');
        $this->addSql('ALTER TABLE guest_requests DROP CONSTRAINT fk_guest_requests_raised_by');
        $this->addSql('ALTER TABLE guest_requests ALTER raised_by_id SET NOT NULL');
        $this->addSql('ALTER TABLE guest_requests ADD CONSTRAINT fk_guest_requests_raised_by FOREIGN KEY (raised_by_id) REFERENCES users (id) ON DELETE CASCADE NOT DEFERRABLE');

        $this->addSql('DELETE FROM service_trays WHERE waiter_id IS NULL');
        $this->addSql('ALTER TABLE service_trays DROP CONSTRAINT fk_dcd077cce9f3d07e');
        $this->addSql('ALTER TABLE service_trays ALTER waiter_id SET NOT NULL');
        $this->addSql('ALTER TABLE service_trays ADD CONSTRAINT fk_dcd077cce9f3d07e FOREIGN KEY (waiter_id) REFERENCES users (id) ON DELETE CASCADE NOT DEFERRABLE');

        $this->addSql('DELETE FROM service_steps WHERE by_id IS NULL');
        $this->addSql('ALTER TABLE service_steps DROP CONSTRAINT fk_9d50e795aae72004');
        $this->addSql('ALTER TABLE service_steps ALTER by_id SET NOT NULL');
        $this->addSql('ALTER TABLE service_steps ADD CONSTRAINT fk_9d50e795aae72004 FOREIGN KEY (by_id) REFERENCES users (id) ON DELETE CASCADE NOT DEFERRABLE');

        $this->addSql('DELETE FROM door_code_redemptions WHERE user_id IS NULL');
        $this->addSql('ALTER TABLE door_code_redemptions DROP CONSTRAINT fk_17ca68e8a76ed395');
        $this->addSql('ALTER TABLE door_code_redemptions ALTER user_id SET NOT NULL');
        $this->addSql('ALTER TABLE door_code_redemptions ADD CONSTRAINT fk_17ca68e8a76ed395 FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE NOT DEFERRABLE');

        $this->addSql('DELETE FROM owner_claims WHERE claimant_id IS NULL');
        $this->addSql('ALTER TABLE owner_claims DROP CONSTRAINT fk_1b593fe09f409843');
        $this->addSql('ALTER TABLE owner_claims ALTER claimant_id SET NOT NULL');
        $this->addSql('ALTER TABLE owner_claims ADD CONSTRAINT fk_1b593fe09f409843 FOREIGN KEY (claimant_id) REFERENCES users (id) ON DELETE CASCADE NOT DEFERRABLE');

        $this->addSql('DELETE FROM guest_data_exports WHERE asked_by_id IS NULL');
        $this->addSql('ALTER TABLE guest_data_exports DROP CONSTRAINT fk_8b1495064f7a72e4');
        $this->addSql('ALTER TABLE guest_data_exports ALTER asked_by_id SET NOT NULL');
        $this->addSql('ALTER TABLE guest_data_exports ADD CONSTRAINT fk_8b1495064f7a72e4 FOREIGN KEY (asked_by_id) REFERENCES users (id) ON DELETE CASCADE NOT DEFERRABLE');
    }
}
