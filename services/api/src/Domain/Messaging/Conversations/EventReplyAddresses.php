<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Conversations;

use App\Entity\Event;
use Doctrine\DBAL\Connection;
use Psl\SecureRandom;
use Psl\Type;
use SensitiveParameter;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** Each event's reply address, `reply+{token}@` the inbound domain (sc-3976): 128 random bits, made the first time it is asked for and never the event's id. */
final readonly class EventReplyAddresses
{
    public function __construct(
        private Connection $connection,
        #[Autowire(env: 'MAIL_REPLY_DOMAIN')]
        private string $domain,
    ) {
    }

    public function addressOf(Event $event): ?string
    {
        if ('' === $this->domain) {
            return null;
        }

        $eventId = $event->getId()->toRfc4122();
        $this->connection->executeStatement('INSERT INTO event_reply_addresses (event_id, token) VALUES (:event, :token) ON CONFLICT (event_id) DO NOTHING', ['event' => $eventId, 'token' => \bin2hex(SecureRandom\bytes(16))]);
        $token = Type\string()->coerce($this->connection->fetchOne('SELECT token FROM event_reply_addresses WHERE event_id = :event', ['event' => $eventId]));

        return 'reply+' . $token . '@' . $this->domain;
    }

    /** The event a token names, unless it is deleted: mail to it is dropped. */
    public function eventOf(#[SensitiveParameter] string $token): ?string
    {
        $eventId = $this->connection->fetchOne(<<<'SQL'
            SELECT a.event_id
              FROM event_reply_addresses a
              JOIN events e ON e.id = a.event_id AND e.deleted_at IS NULL
             WHERE a.token = :token
            SQL, ['token' => $token]);

        return \is_string($eventId) ? $eventId : null;
    }
}
