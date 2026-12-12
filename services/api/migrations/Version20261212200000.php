<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;
use RuntimeException;

final class Version20261212200000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'No copy given to the kitchen holds anybody deleted from its event; the counts stay as given (sc-157231).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            UPDATE kitchen_copies k
            SET    sheet = jsonb_set(k.sheet, '{allergic}', COALESCE(
                       (SELECT jsonb_agg(person ORDER BY at)
                        FROM   jsonb_array_elements(k.sheet -> 'allergic') WITH ORDINALITY AS rows (person, at)
                        WHERE  EXISTS (SELECT 1 FROM guests g WHERE g.event_id = k.event_id AND g.id::text = person ->> 'id')),
                       '[]'::jsonb))
            WHERE  jsonb_typeof(k.sheet -> 'allergic') = 'array'
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE kitchen_copies k
            SET    sheet = jsonb_set(k.sheet, '{people}', COALESCE(
                       (SELECT jsonb_agg(person ORDER BY at)
                        FROM   jsonb_array_elements(k.sheet -> 'people') WITH ORDINALITY AS rows (person, at)
                        WHERE  EXISTS (SELECT 1 FROM guests g WHERE g.event_id = k.event_id AND g.id::text = person ->> 'id')),
                       '[]'::jsonb))
            WHERE  jsonb_typeof(k.sheet -> 'people') = 'array'
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE kitchen_copies k
            SET    sheet = jsonb_set(k.sheet, '{changes,lines}', COALESCE(
                       (SELECT jsonb_agg(CASE
                                   WHEN line ->> 'guest' IS NULL
                                     OR EXISTS (SELECT 1 FROM guests g WHERE g.event_id = k.event_id AND g.id::text = line ->> 'guest') THEN line
                                   ELSE line || '{"guest": null, "who": null}'::jsonb
                               END ORDER BY at)
                        FROM   jsonb_array_elements(k.sheet #> '{changes,lines}') WITH ORDINALITY AS lines (line, at)),
                       '[]'::jsonb))
            WHERE  jsonb_typeof(k.sheet #> '{changes,lines}') = 'array'
            SQL);
    }

    public function down(Schema $schema): void
    {
        throw new RuntimeException('What this took out of the copies was deleted by its host and is kept nowhere.');
    }
}
