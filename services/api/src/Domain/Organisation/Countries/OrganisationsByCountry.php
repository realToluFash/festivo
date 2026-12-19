<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Countries;

use App\Domain\Organisation\OwnOrganisations;
use App\Domain\Organisation\Regions;
use Doctrine\DBAL\Connection;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Yaml\Yaml;
use UnexpectedValueException;

/** Organisations and their contracts by billing country, and a critical line for each country whose law [legal] has not read once it has enough of them (sc-158866). */
final readonly class OrganisationsByCountry
{
    public const int ORGANISATIONS_AT = 5;

    public const int CONTRACTS_AT = 1;

    /** @var list<string> */
    private array $countriesRead;

    public function __construct(
        private Connection $connection,
        private LoggerInterface $logger,
        private OwnOrganisations $ownOrganisations,
        #[Autowire('%kernel.project_dir%/config/legal/countries-read.yaml')]
        string $countriesReadFile,
    ) {
        $this->countriesRead = Type\shape(['countries' => Type\vec(Type\string())])->coerce(Yaml::parseFile($countriesReadFile))['countries'];

        foreach ($this->countriesRead as $code) {
            if (!Regions::isCountry($code)) {
                throw new UnexpectedValueException('The countries legal has read include ' . $code . ', which is not a country.');
            }
        }
    }

    /** @return list<CountryCount> every billing country with an organisation, by country code */
    public function count(): array
    {
        $rows = Type\vec(Type\shape([
            'country_code' => Type\string(),
            'organisations' => Type\int(),
            'contracts' => Type\int(),
        ]))->coerce($this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT b.country_code, CAST(COUNT(*) AS integer) AS organisations, CAST(COALESCE(SUM(c.contracts), 0) AS integer) AS contracts
                FROM organisations o
                JOIN subscriptions s ON s.organisation_id = o.id
                JOIN billing_accounts b ON b.id = s.billing_account_id
                LEFT JOIN (SELECT organisation_id, COUNT(*) AS contracts FROM contracts GROUP BY organisation_id) c ON c.organisation_id = o.id
                WHERE o.deleted_at IS NULL
                  AND NOT (o.id = ANY (CAST(:own AS uuid[])))
                GROUP BY b.country_code
                ORDER BY b.country_code
                SQL,
            ['own' => $this->ownOrganisations->asSqlArray()],
        ));

        $counts = Vec\map($rows, static fn (array $row): CountryCount => new CountryCount($row['country_code'], $row['organisations'], $row['contracts']));

        foreach ($counts as $count) {
            if (!Iter\contains($this->countriesRead, $count->countryCode) && ($count->organisations >= self::ORGANISATIONS_AT || $count->contracts >= self::CONTRACTS_AT)) {
                $this->logger->critical(Str\format('Soirely has %d organisations and %d contracts in %s; [legal] reads its law before more are sold there (sc-127912).', $count->organisations, $count->contracts, $count->countryCode), [
                    'symptom' => 'country_law_unread',
                    'country' => $count->countryCode,
                    'organisations' => $count->organisations,
                    'contracts' => $count->contracts,
                ]);
            }
        }

        return $counts;
    }
}
