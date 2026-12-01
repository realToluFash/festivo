<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Cue;

use App\Domain\RunOfShow\Screen\ScreenSignal;
use App\Entity\CueLink;
use App\Entity\Event;
use App\Http\Exception\ApiException;
use App\Http\LinkTokens;
use App\Repository\CueLinkRepository;
use App\Repository\ScheduleItemRepository;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use SensitiveParameter;
use Symfony\Component\Uid\Uuid;

/**
 * The cue links (sc-3896), one for each owner name on the event's schedule, each token made by LinkTokens and cut to 128 bits. A link belongs to the name: while no item carries it the link shows nothing, and it works again once an item carries the name again, unless it was replaced.
 */
final readonly class CueLinks
{
    private const string PURPOSE = 'cue-link';

    private const int TOKEN_BYTES = 16;

    public function __construct(
        private LinkTokens $linkTokens,
        private CueLinkRepository $cueLinkRepository,
        private ScheduleItemRepository $scheduleItemRepository,
        private EntityManagerInterface $entityManager,
        private Connection $connection,
        private ScreenSignal $screenSignal,
        private ClockInterface $clock,
    ) {
    }

    /**
     * By each owner's earliest item; an owner's link is made on first ask, and two asks at once agree on one.
     *
     * @return list<array{name: string, link: CueLink}>
     */
    public function of(Event $event): array
    {
        $names = OwnerName::namesOn($this->scheduleItemRepository->findOnEvent($event));
        $current = $this->cueLinkRepository->findCurrentOn($event);
        $missing = Vec\filter(Vec\keys($names), static fn (string $key): bool => !isset($current[$key]));

        foreach ($missing as $key) {
            $this->insert($event, $key);
        }

        if ([] !== $missing) {
            $current = $this->cueLinkRepository->findCurrentOn($event);
        }

        $links = [];

        foreach ($names as $key => $name) {
            if (isset($current[$key])) {
                $links[] = ['name' => $name, 'link' => $current[$key]];
            }
        }

        return $links;
    }

    /** The old token shows the ended page from the flush, and an open page on it is told to ask again at once. */
    public function replace(Event $event, string $key): void
    {
        if (!isset(OwnerName::namesOn($this->scheduleItemRepository->findOnEvent($event))[$key])) {
            throw ApiException::notFound('access.not_found');
        }

        $this->entityManager->wrapInTransaction(function () use ($event, $key): void {
            $this->entityManager->refresh($event, LockMode::PESSIMISTIC_WRITE);
            $old = $this->cueLinkRepository->findCurrentOn($event)[$key] ?? null;

            if (null !== $old) {
                $old->setReplacedAt($this->clock->now());
                $this->entityManager->flush();
            }

            $seed = LinkTokens::seed();
            $this->entityManager->persist(new CueLink($event, $key, $seed, LinkTokens::hash($this->token($seed))));
        });

        $this->screenSignal->send($event);
    }

    public function find(#[SensitiveParameter] string $token): ?CueLink
    {
        return '' === $token ? null : $this->cueLinkRepository->findOneByTokenHash(LinkTokens::hash($token));
    }

    public function tokenOf(CueLink $link): string
    {
        return $this->token($link->getSeed());
    }

    private function insert(Event $event, string $key): void
    {
        $seed = LinkTokens::seed();
        $this->connection->executeStatement(<<<'SQL'
            INSERT INTO cue_links (id, event_id, owner_key, seed, token_hash, replaced_at, created_at, updated_at)
            VALUES (:id, :event, :key, :seed, :hash, NULL, NOW(), NOW())
            ON CONFLICT (event_id, owner_key) WHERE replaced_at IS NULL DO NOTHING
            SQL, [
            'id' => Uuid::v7()->toRfc4122(),
            'event' => $event->getId()->toRfc4122(),
            'key' => $key,
            'seed' => $seed,
            'hash' => LinkTokens::hash($this->token($seed)),
        ]);
    }

    private function token(string $seed): string
    {
        return $this->linkTokens->token(self::PURPOSE, $seed, self::TOKEN_BYTES);
    }
}
