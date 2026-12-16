<?php

declare(strict_types=1);

namespace App\Tests\Traits;

use App\Domain\Billing\Catalogue\CatalogueKeeper;
use App\Enum\CataloguePart;
use App\Repository\CatalogueVersionRepository;

/** @phpstan-require-extends \Symfony\Bundle\FrameworkBundle\Test\KernelTestCase */
trait OffersEnterpriseTrials
{
    /**
     * @template T of object
     *
     * @param class-string<T> $id
     *
     * @return T
     */
    abstract protected static function service(string $id): object;

    /** The migration publishes the trial at the moment it runs, which a mocked clock is usually before. */
    private static function offerEnterpriseTrialsNow(): void
    {
        $trial = self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::Plans, '2026-12-13 enterprise trial')
            ?? self::fail('The Enterprise trial version is missing.');

        self::service(CatalogueKeeper::class)->publish(CataloguePart::Plans, 'enterprise trial, from the test clock', $trial->getTerms(), 'The trial terms, in force at the test clock.', 'Ada at Soirely');
    }
}
