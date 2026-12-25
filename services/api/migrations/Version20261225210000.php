<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261225210000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Remembers that a cue link was refused for credits, with the country and language a fresh code is priced by (sc-209954).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE cue_text_refusals (
                link_id       UUID NOT NULL,
                country_code  VARCHAR(2) NOT NULL,
                locale        VARCHAR(8) NOT NULL,
                PRIMARY KEY (link_id)
            )
            SQL);
        $this->addSql('ALTER TABLE cue_text_refusals ADD CONSTRAINT fk_cue_text_refusal_link FOREIGN KEY (link_id) REFERENCES event_links (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE cue_text_refusals');
    }
}
