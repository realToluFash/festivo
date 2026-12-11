<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Audit\Auditor;
use App\Domain\Staff\RosterNames;
use App\Entity\Event;
use App\Entity\SeatingSection;
use App\Entity\ServiceQueue;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\RealtimeTopic;
use App\Http\EntityTag;
use App\Http\Exception\ApiException;
use App\Realtime\RealtimePublisher;
use App\Repository\ServiceQueueRepository;
use Closure;
use DateTimeImmutable;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

/**
 * The floor lead's changes to a section's queue (sc-36033): Bring forward, Move up, Move down, and Build the queue's Save.
 *
 * @phpstan-import-type QueueRead from QueueOrders
 */
final readonly class ServiceQueues
{
    public const string MOVED = 'service.queue_moved';
    public const string BUILT = 'service.queue_built';

    public function __construct(
        private QueueOrders $queueOrders,
        private ServiceQueueRepository $serviceQueueRepository,
        private RosterNames $rosterNames,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private RealtimePublisher $realtimePublisher,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
    ) {
    }

    /** @param 'forward'|'up'|'down' $move */
    public function move(SeatingSection $section, string $key, string $move, User $by): array
    {
        $event = $section->getPlan()->getEvent();

        return $this->changed($event, $section, function (DateTimeImmutable $now) use ($event, $section, $key, $move, $by): bool {
            $tables = $this->queueOrders->tablesOf($section);
            $places = QueuePlaces::keys($tables);
            $from = \array_search($key, $places, true);

            if (false === $from) {
                throw $this->unmatched();
            }

            $to = match ($move) {
                'forward' => 0,
                'up' => Math\maxva(0, $from - 1),
                'down' => Math\minva(Math\maxva(0, Iter\count($places) - 1), $from + 1),
            };

            if ($to === $from) {
                return false;
            }

            $others = Vec\values(Vec\filter($places, static fn (string $one): bool => $one !== $key));
            $this->kept($event, $section, $places)->reorder([...Vec\slice($others, 0, $to), $key, ...Vec\slice($others, $to)], $by, $now);
            $this->auditor->record(self::MOVED, 'Event', $event->getId(), Actor::User, $by->getId(), $by->getName(), [
                'section' => [null, $section->getName()],
                'table' => [null, QueueOrders::placeWords($tables)[$key] ?? $key],
                'place' => [$from + 1, $to + 1],
            ]);

            return true;
        });
    }

    /** @param list<string> $places */
    public function rebuild(SeatingSection $section, array $places, ?string $ifMatch, User $by): array
    {
        $event = $section->getPlan()->getEvent();

        if (null === $ifMatch || '*' === Str\trim($ifMatch)) {
            throw new ApiException(ErrorCode::PreconditionRequired, 'service.queue_version_required');
        }

        return $this->changed($event, $section, function (DateTimeImmutable $now) use ($event, $section, $places, $ifMatch, $by): bool {
            $tables = $this->queueOrders->tablesOf($section);
            $standing = QueuePlaces::keys($tables);
            $queue = $this->serviceQueueRepository->findOneOf($section);

            if (!EntityTag::matches($ifMatch, EntityTag::of($queue?->getVersion() ?? 0))) {
                $changedBy = $queue?->getChangedBy();

                throw new ApiException(ErrorCode::PreconditionFailed, 'service.queue_changed_since', members: [
                    'queue' => $this->queueOrders->readOf($section),
                    ...(null === $changedBy ? [] : ['changedBy' => $this->rosterNames->of($event)($changedBy)]),
                ]);
            }

            if (Iter\count($places) !== Iter\count(Vec\unique($places)) || Vec\sort($places) !== Vec\sort($standing)) {
                throw $this->unmatched();
            }

            if ($places === $standing) {
                return false;
            }

            $this->kept($event, $section, $standing)->reorder($places, $by, $now);
            $words = QueueOrders::placeWords($tables);
            $named = static fn (array $keys): array => Vec\map($keys, static fn (string $key): array|string => $words[$key] ?? $key);
            $this->auditor->record(self::BUILT, 'Event', $event->getId(), Actor::User, $by->getId(), $by->getName(), [
                'section' => [null, $section->getName()],
                'order' => [$named($standing), $named($places)],
            ]);

            return true;
        });
    }

    /**
     * Under the lock every service write takes, but without ServiceWrites' course and room reads: an order changes neither, and reading them twice held the lead's answer back (sc-36033).
     *
     * @return QueueRead
     */
    private function changed(Event $event, SeatingSection $section, Closure $change): array
    {
        $changed = $this->entityManager->wrapInTransaction(function () use ($event, $change): bool {
            $this->entityManager->lock($event, LockMode::PESSIMISTIC_WRITE);
            $changed = $change($this->clock->now());
            $this->entityManager->flush();

            return $changed;
        });
        $queue = $this->queueOrders->readOf($section);

        if ($changed) {
            $this->realtimePublisher->publish(RealtimeTopic::EventService, $event->getId()->toRfc4122(), ['type' => 'queue', 'queue' => $queue]);
        }

        return $queue;
    }

    /** @param list<string> $places as they stand */
    private function kept(Event $event, SeatingSection $section, array $places): ServiceQueue
    {
        $queue = $this->serviceQueueRepository->findOneOf($section);

        if (null === $queue) {
            $queue = new ServiceQueue($event, $section, $places);
            $this->entityManager->persist($queue);
        }

        return $queue;
    }

    private function unmatched(): ApiException
    {
        return ApiException::validation([['propertyPath' => 'places', 'message' => $this->translator->trans('service.queue_unmatched'), 'code' => ErrorCode::ValidationFailed->value]]);
    }
}
