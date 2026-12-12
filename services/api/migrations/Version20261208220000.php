<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261208220000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'What each paid message was for, on its reservation and its usage record, worked out from the message for what was metered before; Other where the message is gone (sc-134121).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql("ALTER TABLE usage_reservations ADD line VARCHAR(20) DEFAULT 'other' NOT NULL");
        $this->addSql("ALTER TABLE usage_records ADD line VARCHAR(20) DEFAULT 'other' NOT NULL");

        $this->addSql(<<<'SQL'
            CREATE TEMPORARY TABLE delivery_lines AS
            SELECT d.id,
                   d.usage_reservation_id,
                   CASE
                       WHEN d.type IN ('guests.host_message', 'guests.host_message_countdown', 'guests.host_message_later') THEN 'guests'
                       WHEN d.type = 'guests.answer_reminder' THEN 'reminders'
                       WHEN d.type = 'run_of_show.cue_soon' THEN 'cues'
                       WHEN d.type = 'staff.link_text' AND t.briefing THEN 'briefing'
                       WHEN d.type = 'staff.link_text' AND t.id IS NOT NULL THEN 'staff_link'
                       WHEN d.type IN ('staff.shift_changed', 'staff.shift_reminder', 'staff.shift_concluded', 'staff.removed_from_event') THEN 'briefing'
                       ELSE 'other'
                   END AS line
            FROM   notification_deliveries d
            JOIN   scheduled_notifications n ON n.id = d.scheduled_notification_id
            LEFT JOIN staff_link_texts t ON t.id::text = n.payload->>'textId'
            WHERE  d.channel IN ('sms', 'whatsapp')
            SQL);

        // The records are never edited (sc-3929); their line is new, so this backfill alone sets it on them.
        $this->addSql('ALTER TABLE usage_records DISABLE TRIGGER usage_records_never_change');
        $this->addSql(<<<'SQL'
            UPDATE usage_records r
            SET    line = d.line
            FROM   delivery_lines d
            WHERE  r.kind IN ('sms', 'whatsapp')
              AND  r.idempotency_key = d.id::text
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE usage_records r
            SET    line = 'cues'
            FROM   cue_text_codes c
            WHERE  r.kind IN ('sms', 'whatsapp')
              AND  r.idempotency_key = c.id::text
            SQL);
        $this->addSql('ALTER TABLE usage_records ENABLE TRIGGER usage_records_never_change');

        $this->addSql(<<<'SQL'
            UPDATE usage_reservations u
            SET    line = d.line
            FROM   delivery_lines d
            WHERE  u.id = d.usage_reservation_id
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE usage_reservations u
            SET    line = 'cues'
            WHERE  u.id IN (SELECT hold FROM cue_texts WHERE hold IS NOT NULL)
               OR  u.id IN (SELECT whatsapp_hold FROM cue_text_codes WHERE whatsapp_hold IS NOT NULL)
               OR  u.id IN (SELECT sms_hold FROM cue_text_codes WHERE sms_hold IS NOT NULL)
            SQL);

        $this->addSql('DROP TABLE delivery_lines');
        $this->addSql('ALTER TABLE usage_reservations ALTER line DROP DEFAULT');
        $this->addSql('ALTER TABLE usage_records ALTER line DROP DEFAULT');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE usage_records DROP line');
        $this->addSql('ALTER TABLE usage_reservations DROP line');
    }
}
