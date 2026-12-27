<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Earlier;

use App\Audit\Auditor;
use App\Domain\RunOfShow\EventDay;
use App\Domain\RunOfShow\Http\EarlierSchedulesSerialiser;
use App\Domain\RunOfShow\Model\ChosenItem;
use App\Domain\RunOfShow\Model\EarlierItem;
use App\Domain\RunOfShow\ScheduleEditor;
use App\Domain\RunOfShow\SchedulePublisher;
use App\Entity\Event;
use App\Entity\ScheduleItem;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Repository\ScheduleItemRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;

/** A schedule started from an earlier one (sc-206154), only while it has no items, so a confirmation sent twice adds nothing the second time. Each item is a new one, so nothing links it back to its source. */
final readonly class ScheduleStarter
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private ScheduleItemRepository $scheduleItemRepository,
        private EarlierSchedules $earlierSchedules,
        private EarlierSchedulesSerialiser $earlierSchedulesSerialiser,
        private SchedulePublisher $schedulePublisher,
        private Auditor $auditor,
    ) {
    }

    /**
     * @param string           $seal   the preview the choice was made on; any other is 409 with a fresh one in `preview`
     * @param list<ChosenItem> $chosen every one must be on the preview and able to come across, or nothing is added
     */
    public function start(Event $event, string $sourceId, string $seal, array $chosen, User $by): int
    {
        $this->entityManager->wrapInTransaction(function () use ($event, $sourceId, $seal, $chosen, $by): void {
            $this->entityManager->refresh($event, LockMode::PESSIMISTIC_WRITE);

            if ($this->scheduleItemRepository->countOnEvent($event) > 0) {
                throw new ApiException(ErrorCode::ScheduleHasItems, 'run_of_show.has_items');
            }

            $source = $this->earlierSchedules->find($event, $by, $sourceId);
            $preview = $this->earlierSchedules->preview($source, $event);

            if ($preview->seal !== $seal) {
                throw new ApiException(ErrorCode::ScheduleSourceChanged, 'run_of_show.source_changed', members: ['preview' => $this->earlierSchedulesSerialiser->preview($preview, $event)]);
            }

            $asItRan = self::checked($preview->items, $chosen);
            $ties = [];

            foreach ($preview->items as $one) {
                if (!Iter\contains_key($asItRan, $one->id)) {
                    continue;
                }

                $item = new ScheduleItem($event, $one->title, $one->startsAt, $by);
                $item->describe($one->title, $one->startsAt, $asItRan[$one->id] ? $one->ranMinutes : $one->lengthMinutes, $one->place, null, $one->ownerRole, null, $one->fixedTime, false, $by);
                $tie = EventDay::track($item) . "\0" . $one->startsAt->format('Y-m-d H:i');
                $item->placeAmongTies($ties[$tie] ?? 0);
                $ties[$tie] = $item->getTieOrder() + 1;
                $this->entityManager->persist($item);
                $this->auditor->record(ScheduleEditor::ADDED, 'ScheduleItem', $item->getId(), Actor::User, $by->getId(), $by->getName(), [
                    ...Auditor::diff([], ScheduleEditor::recorded($item)),
                    'startedFrom' => [null, $source->getId()->toRfc4122()],
                ]);
            }

            $this->entityManager->flush();
        });

        $this->schedulePublisher->published($event);

        return Iter\count($chosen);
    }

    /**
     * @param list<EarlierItem> $items
     * @param list<ChosenItem>  $chosen
     *
     * @return non-empty-array<string, bool> whether each chosen item takes the length it ran, by its id
     */
    private static function checked(array $items, array $chosen): array
    {
        $asItRan = [];

        foreach ($chosen as $one) {
            $item = Iter\search($items, static fn (EarlierItem $item): bool => $item->id === $one->id);

            if (null === $item || null !== $item->leftOut || ($one->asItRan && null === $item->ranMinutes) || Iter\contains_key($asItRan, $one->id)) {
                throw self::refused();
            }

            $asItRan[$one->id] = $one->asItRan;
        }

        return [] === $asItRan ? throw self::refused() : $asItRan;
    }

    private static function refused(): ApiException
    {
        return ApiException::validation([['propertyPath' => 'items', 'message' => 'validation.invalid_shape', 'code' => ErrorCode::ValidationFailed->value]]);
    }
}
