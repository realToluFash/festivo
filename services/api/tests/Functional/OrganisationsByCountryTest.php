<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\Countries\CountryCount;
use App\Domain\Organisation\Countries\OrganisationsByCountry;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\OwnOrganisations;
use App\Domain\User\UserRegistrar;
use App\Entity\Contract;
use App\Entity\Organisation;
use App\Enum\PaymentTerms;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\RecordingLogger;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Override;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\File;
use Psl\Filesystem;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\Uid\Uuid;
use UnexpectedValueException;

final class OrganisationsByCountryTest extends ApiTestCase
{
    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string COUNTRIES_READ = __DIR__ . '/../../config/legal/countries-read.yaml';

    private int $accounts = 0;

    /** @var list<non-empty-string> */
    private array $writtenFiles = [];

    #[Override]
    protected function tearDown(): void
    {
        foreach ($this->writtenFiles as $path) {
            Filesystem\delete_file($path);
        }

        parent::tearDown();
    }

    #[Test]
    public function theStorysCasesAlertForTheFifthKenyanAndTheFirstCanadianContractAndNotOnceKenyaIsRead(): void
    {
        foreach (Vec\range(1, 4) as $n) {
            $this->organisation(Str\format('Nairobi %d', $n), 'KE');
        }

        self::assertSame([], $this->critical(null));

        $this->organisation('Nairobi 5', 'KE');

        self::assertSame(['Soirely has 5 organisations and 0 contracts in KE; [legal] reads its law before more are sold there (sc-127912).'], $this->critical(null));

        $this->contract($this->organisation('Toronto', 'CA'));
        foreach (Vec\range(1, 6) as $n) {
            $this->organisation(Str\format('Dublin %d', $n), 'IE');
        }
        $this->contract($this->organisation('Lagos 1', 'NG'));
        $this->contract($this->organisation('Lagos 2', 'NG'));
        $gone = $this->organisation('Nairobi gone', 'KE');
        $own = $this->organisation('Soirely Kenya', 'KE');
        self::service(Connection::class)->executeStatement('UPDATE organisations SET deleted_at = NOW() WHERE id = :id', ['id' => $gone->getId()->toRfc4122()]);

        $logger = new RecordingLogger();
        $counts = new OrganisationsByCountry(self::service(Connection::class), $logger, new OwnOrganisations($own->getId()->toRfc4122()), self::COUNTRIES_READ)->count();

        self::assertEquals([
            new CountryCount('CA', 1, 1),
            new CountryCount('IE', 6, 0),
            new CountryCount('KE', 5, 0),
            new CountryCount('NG', 2, 2),
        ], $counts);
        self::assertSame([
            'Soirely has 1 organisations and 1 contracts in CA; [legal] reads its law before more are sold there (sc-127912).',
            'Soirely has 5 organisations and 0 contracts in KE; [legal] reads its law before more are sold there (sc-127912).',
        ], $this->messages($logger));

        $withKenya = $this->countriesReadWith('KE');

        self::assertSame(
            ['Soirely has 1 organisations and 1 contracts in CA; [legal] reads its law before more are sold there (sc-127912).'],
            $this->critical($own->getId()->toRfc4122(), $withKenya),
        );
    }

    #[Test]
    public function theCommandPrintsEveryCountryWithBothNumbersAndWritesNothing(): void
    {
        $this->contract($this->organisation('Toronto', 'CA'));
        $this->organisation('London', 'GB');
        $connection = self::service(Connection::class);
        $before = Vec\map(['organisations', 'subscriptions', 'billing_accounts', 'contracts'], static fn (string $table): array => $connection->fetchAllAssociative(Str\format('SELECT * FROM %s ORDER BY id', $table)));

        $tester = new CommandTester(new Application(self::$kernel ?? self::fail('no kernel'))->find('app:organisations-by-country:count'));
        $tester->execute([]);

        self::assertSame(0, $tester->getStatusCode());
        self::assertSame("CA: 1 organisations, 1 contracts.\nGB: 1 organisations, 0 contracts.", Str\trim($tester->getDisplay()));
        self::assertSame($before, Vec\map(['organisations', 'subscriptions', 'billing_accounts', 'contracts'], static fn (string $table): array => $connection->fetchAllAssociative(Str\format('SELECT * FROM %s ORDER BY id', $table))));
    }

    #[Test]
    #[TestWith(['UK'])]
    #[TestWith(['ke'])]
    public function aCodeThatIsNotACountryInTheListStopsTheCount(string $code): void
    {
        $this->expectException(UnexpectedValueException::class);
        $this->expectExceptionMessage(Str\format('The countries legal has read include %s, which is not a country.', $code));

        new OrganisationsByCountry(self::service(Connection::class), new RecordingLogger(), new OwnOrganisations(null), $this->countriesReadWith($code));
    }

    /** @return list<string> */
    private function critical(?string $ownOrganisations, string $countriesRead = self::COUNTRIES_READ): array
    {
        $logger = new RecordingLogger();
        new OrganisationsByCountry(self::service(Connection::class), $logger, new OwnOrganisations($ownOrganisations), $countriesRead)->count();

        return $this->messages($logger);
    }

    /** @return list<string> */
    private function messages(RecordingLogger $logger): array
    {
        return Vec\map(Vec\filter($logger->records, static fn (array $record): bool => 'critical' === $record['level']), static fn (array $record): string => $record['message']);
    }

    private function countriesReadWith(string $country): string
    {
        $path = Type\non_empty_string()->coerce(Str\format('%s/countries-read-%s.yaml', \sys_get_temp_dir(), Uuid::v4()->toRfc4122()));
        File\write($path, File\read(self::COUNTRIES_READ) . Str\format("    - %s\n", $country));
        $this->writtenFiles[] = $path;

        return $path;
    }

    private function organisation(string $name, string $country): Organisation
    {
        ++$this->accounts;
        $owner = self::service(UserRegistrar::class)->register(Str\format('owner%d@example.test', $this->accounts), 'Owner', self::PASSWORD)->user;
        $organisation = self::service(OrganisationFounder::class)->found($owner, $name, 'GB', 'Europe/London');
        self::em()->flush();
        self::service(Connection::class)->executeStatement(
            'UPDATE billing_accounts SET country_code = :country WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = :organisation)',
            ['country' => $country, 'organisation' => $organisation->getId()->toRfc4122()],
        );

        return $organisation;
    }

    private function contract(Organisation $organisation): void
    {
        $subscription = self::service(SubscriptionRepository::class)->findCurrentOf($organisation->getId());
        self::em()->persist(new Contract(
            $organisation,
            $subscription->getBillingAccount(),
            $subscription->getCatalogueVersion(),
            new DateTimeImmutable('2027-01-01'),
            new DateTimeImmutable('2027-12-31'),
            100_000,
            'GBP',
            null,
            null,
            PaymentTerms::Net30,
            null,
            [],
            Uuid::v7(),
            'Staff',
            'Signed',
        ));
        self::em()->flush();
    }
}
