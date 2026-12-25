<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Cue\Texts;

use App\Entity\EventLink;
use Doctrine\DBAL\Connection;
use Psl\Type;

/** The credit refusal a cue link still shows (sc-209954), at most one for each link: two presses refused at once leave one. */
final readonly class CueTextRefusals
{
    public function __construct(
        private Connection $connection,
    ) {
    }

    public function record(EventLink $link, string $country, string $locale): void
    {
        $this->connection->executeStatement(
            <<<'SQL'
                INSERT INTO cue_text_refusals (link_id, country_code, locale)
                VALUES (:link, :country, :locale)
                ON CONFLICT (link_id) DO UPDATE SET country_code = EXCLUDED.country_code, locale = EXCLUDED.locale
                SQL,
            ['link' => $link->getId()->toRfc4122(), 'country' => $country, 'locale' => $locale],
        );
    }

    /** @return array{country_code: string, locale: string}|null */
    public function of(EventLink $link): ?array
    {
        $refusal = $this->connection->fetchAssociative('SELECT country_code, locale FROM cue_text_refusals WHERE link_id = ?', [$link->getId()->toRfc4122()]);

        return false === $refusal ? null : Type\shape(['country_code' => Type\string(), 'locale' => Type\string()])->coerce($refusal);
    }

    public function forget(EventLink $link): void
    {
        $this->connection->executeStatement('DELETE FROM cue_text_refusals WHERE link_id = ?', [$link->getId()->toRfc4122()]);
    }
}
