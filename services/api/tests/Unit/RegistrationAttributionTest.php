<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\User\Registration\RegistrationAttribution;
use App\Enum\RegistrationSource;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Cache\Adapter\ArrayAdapter;

final class RegistrationAttributionTest extends TestCase
{
    #[Test]
    public function productionDiscardsTheSourceBeforeTheNoticeIsPublished(): void
    {
        $attribution = new RegistrationAttribution(new ArrayAdapter(), appEnv: 'prod', noticePublished: false);

        self::assertNull($attribution->source('meta'));
    }

    #[Test]
    public function productionAcceptsTheSourceAfterTheNoticeIsPublished(): void
    {
        $attribution = new RegistrationAttribution(new ArrayAdapter(), appEnv: 'prod', noticePublished: true);

        self::assertSame(RegistrationSource::Meta, $attribution->source('meta'));
    }
}
