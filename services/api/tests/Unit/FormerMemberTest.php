<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Locale\FormerMember;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Translation\IdentityTranslator;

final class FormerMemberTest extends TestCase
{
    #[Test]
    public function onlyAnErasedNameReadsAsAFormerMember(): void
    {
        $formerMember = new FormerMember(new IdentityTranslator());

        self::assertSame(FormerMember::KEY, $formerMember->named(''));
        self::assertSame('Kemi Balogun', $formerMember->named('Kemi Balogun'));
        self::assertNull($formerMember->named(null));
    }
}
