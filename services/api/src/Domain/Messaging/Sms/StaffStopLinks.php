<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Sms;

use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Entity\StaffStopLink;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Encoding\Base64;
use Psl\Str;
use Psl\Type;
use Psr\Clock\ClockInterface;
use SensitiveParameter;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Uid\Uuid;
use Throwable;

/**
 * The stop link a staff text ends on where its sender takes no reply (sc-77904): Your messages for one organisation and the number the text went to, never for the person or their staff link. Its token names the stored link and is signed for its organisation; it never expires, so the link works from a text of any age, after Replace link, a new number on the entry and the person's removal.
 */
final readonly class StaffStopLinks
{
    /** The page the link opens, the token after the `#`, which no server and no referrer ever sees. */
    public const string PAGE = '/your-messages/staff#';

    public const int TOKEN_LENGTH = 44;

    public function __construct(
        private EntityManagerInterface $entityManager,
        private GuestSuppressions $guestSuppressions,
        private ClockInterface $clock,
        #[SensitiveParameter]
        #[Autowire('%kernel.secret%')]
        private string $secret,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
    }

    /** The one link for this organisation and number, made the first time a text needs it. */
    public function url(Uuid $organisation, string $number): string
    {
        $connection = $this->entityManager->getConnection();
        $hash = $this->guestSuppressions->hashOf($number);
        $connection->executeStatement(
            <<<'SQL'
                INSERT INTO staff_stop_links (id, organisation_id, address_hash, created_at)
                VALUES (:id, :organisation, :hash, :now)
                ON CONFLICT (organisation_id, address_hash) DO NOTHING
                SQL,
            ['id' => Uuid::v4()->toRfc4122(), 'organisation' => $organisation->toRfc4122(), 'hash' => $hash, 'now' => $this->clock->now()],
            ['now' => Types::DATETIME_IMMUTABLE],
        );
        $id = Uuid::fromString(Type\string()->coerce($connection->fetchOne(
            'SELECT id FROM staff_stop_links WHERE organisation_id = :organisation AND address_hash = :hash',
            ['organisation' => $organisation->toRfc4122(), 'hash' => $hash],
        )));

        return self::page($this->webOrigin) . self::encode($id->toBinary()) . $this->signature($id, $organisation);
    }

    /** The link's page with a token's worth of stand-in characters, to count a text's parts before any link is made. */
    public static function standIn(string $webOrigin): string
    {
        return self::page($webOrigin) . Str\repeat('x', self::TOKEN_LENGTH);
    }

    /** @return ?StaffStopLink null for a token that was cut, tampered with or never issued */
    public function of(#[SensitiveParameter] string $token): ?StaffStopLink
    {
        if (self::TOKEN_LENGTH !== Str\Byte\length($token)) {
            return null;
        }

        try {
            $id = Uuid::fromBinary(Base64\decode(Str\Byte\slice($token, 0, 22), Base64\Variant::UrlSafe, explicitPadding: false));
        } catch (Throwable) {
            return null;
        }

        $link = $this->entityManager->find(StaffStopLink::class, $id);

        return null !== $link && \hash_equals($this->signature($id, $link->getOrganisation()->getId()), Str\Byte\slice($token, 22)) ? $link : null;
    }

    private function signature(Uuid $id, Uuid $organisation): string
    {
        return self::encode(Str\Byte\slice(\hash_hmac('sha256', 'stop:staff:texts:' . $id->toRfc4122() . ':' . $organisation->toRfc4122(), $this->secret, true), 0, 16));
    }

    private static function page(string $webOrigin): string
    {
        return Str\trim_right($webOrigin, '/') . self::PAGE;
    }

    private static function encode(string $bytes): string
    {
        return Base64\encode($bytes, Base64\Variant::UrlSafe, padding: false);
    }
}
