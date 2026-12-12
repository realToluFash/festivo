<?php

declare(strict_types=1);

namespace App\Domain\Staff\Link;

use App\Entity\StaffLinkToken;
use App\Entity\StaffMember;
use App\Http\LinkTokens;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Encoding\Base64;
use Psl\SecureRandom;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** A new token for a person's own link (sc-3912), kept only as its SHA-256: each copy, share and text has its own, and earlier ones keep working. The caller flushes. */
final readonly class StaffLinkIssuer
{
    public const string PATH = '/w/';

    private const int TOKEN_BYTES = 16;

    public function __construct(
        private EntityManagerInterface $entityManager,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
    }

    /** The link with its plain token, which is returned once and never kept. */
    public function issue(StaffMember $entry): string
    {
        $token = Base64\encode(SecureRandom\bytes(self::TOKEN_BYTES), Base64\Variant::UrlSafe, padding: false);
        $this->entityManager->persist(new StaffLinkToken($entry, LinkTokens::hash($token)));

        return $this->webOrigin . self::PATH . $token;
    }
}
