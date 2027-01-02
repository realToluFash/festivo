<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261227100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Tells a request to join nobody answered, on channel expiry, from one turned down by somebody whose account is gone (sc-8530).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            UPDATE membership_transitions step
               SET channel = 'expiry'
             WHERE step.from_status = 'pending_approval'
               AND step.to_status = 'left_or_removed'
               AND step.channel = 'settings'
               AND step.actor_id IS NULL
               AND NOT EXISTS (
                       SELECT 1
                         FROM audit_entries entry
                        WHERE entry.subject_type = 'Membership'
                          AND entry.subject_id = step.membership_id
                          AND entry.action = 'membership.turned_down'
                          AND entry.occurred_at >= step.occurred_at
                          AND NOT EXISTS (
                                  SELECT 1
                                    FROM membership_transitions asked
                                   WHERE asked.membership_id = step.membership_id
                                     AND asked.to_status = 'pending_approval'
                                     AND (asked.occurred_at, asked.id) > (step.occurred_at, step.id)
                                     AND asked.occurred_at <= entry.occurred_at
                              )
                   )
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            UPDATE membership_transitions
               SET channel = 'settings'
             WHERE channel = 'expiry'
            SQL);
    }
}
