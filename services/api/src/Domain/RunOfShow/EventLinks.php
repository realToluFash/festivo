<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow;

use App\Domain\RunOfShow\Screen\ScreenSignal;
use App\Entity\Event;
use App\Entity\EventLink;
use App\Enum\LinkPurpose;
use App\Http\LinkTokens;
use App\Repository\EventLinkRepository;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use SensitiveParameter;
use Symfony\Component\Uid\Uuid;

/**
 * An event's replaceable no-sign-in links, one for each key its purpose names, each token made by LinkTokens under the purpose and cut to 128 bits. The room screens' places (sc-3897) and the cue links' owners (sc-3896) decide only which keys exist.
 */
final readonly class EventLinks
{
    private const int TOKEN_BYTES = 16;

    public function __construct(
        private LinkTokens $linkTokens,
        private EventLinkRepository $eventLinkRepository,
        private EntityManagerInterface $entityManager,
        private Connection $connection,
        private ScreenSignal $screenSignal,
        private ClockInterface $clock,
    ) {
    }

    /**
     * In the order of `$keys`; a key's link is made on first ask, and two asks at once agree on one.
     *
     * @param list<string> $keys
     *
     * @return list<EventLink>
     */
    public function of(Event $event, LinkPurpose $purpose, array $keys): array
    {
        $current = $this->eventLinkRepository->findCurrentOn($event, $purpose);
        $missing = Vec\filter($keys, static fn (string $key): bool => !isset($current[$key]));

        foreach ($missing as $key) {
            $this->insert($event, $purpose, $key);
        }

        if ([] !== $missing) {
            $current = $this->eventLinkRepository->findCurrentOn($event, $purpose);
        }

        return Vec\filter_nulls(Vec\map($keys, static fn (string $key): ?EventLink => $current[$key] ?? null));
    }

    /** The old token answers that it no longer works from the flush, and a page open on it is told to ask again at once. */
    public function replace(Event $event, LinkPurpose $purpose, string $key): void
    {
        $this->entityManager->wrapInTransaction(function () use ($event, $purpose, $key): void {
            $this->entityManager->refresh($event, LockMode::PESSIMISTIC_WRITE);
            $old = $this->eventLinkRepository->findCurrentOn($event, $purpose)[$key] ?? null;

            if (null !== $old) {
                $old->setReplacedAt($this->clock->now());
                $this->entityManager->flush();
            }

            $seed = LinkTokens::seed();
            $this->entityManager->persist(new EventLink($event, $purpose, $key, $seed, LinkTokens::hash($this->token($purpose, $seed))));
        });

        $this->screenSignal->send($event);
    }

    public function find(LinkPurpose $purpose, #[SensitiveParameter] string $token): ?EventLink
    {
        return '' === $token ? null : $this->eventLinkRepository->findOneByTokenHash($purpose, LinkTokens::hash($token));
    }

    public function tokenOf(EventLink $link): string
    {
        return $this->token($link->getPurpose(), $link->getSeed());
    }

    private function insert(Event $event, LinkPurpose $purpose, string $key): void
    {
        $seed = LinkTokens::seed();
        $this->connection->executeStatement(<<<'SQL'
            INSERT INTO event_links (id, event_id, purpose, link_key, seed, token_hash, replaced_at, created_at, updated_at)
            VALUES (:id, :event, :purpose, :key, :seed, :hash, NULL, NOW(), NOW())
            ON CONFLICT (event_id, purpose, link_key) WHERE replaced_at IS NULL DO NOTHING
            SQL, [
            'id' => Uuid::v7()->toRfc4122(),
            'event' => $event->getId()->toRfc4122(),
            'purpose' => $purpose->value,
            'key' => $key,
            'seed' => $seed,
            'hash' => LinkTokens::hash($this->token($purpose, $seed)),
        ]);
    }

    private function token(LinkPurpose $purpose, string $seed): string
    {
        return $this->linkTokens->token($purpose->value, $seed, self::TOKEN_BYTES);
    }
}
