<?php

declare(strict_types=1);

namespace App\Domain\Staff\ShiftNotice;

use App\Domain\Messaging\Interfaces\NotificationPreferencesInterface;
use App\Domain\Messaging\Interfaces\StaffReachInterface;
use App\Domain\Messaging\PushTargets;
use App\Domain\Staff\Link\Text\StaffTextStops;
use App\Entity\Event;
use App\Entity\StaffMember;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\ShiftNoticeRoute;
use Psl\Dict;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** Who a change notice can reach (sc-4333): signed in to the app with notifications allowed, on the phone and in their own Event day switch. Anyone else is texted at the number on their roster entry, unless it stopped texts (sc-96965). The send, the roster and the removal question all read this one test. */
final readonly class ShiftNoticeReach implements StaffReachInterface
{
    public function __construct(
        private PushTargets $pushTargets,
        private NotificationPreferencesInterface $notificationPreferences,
        private StaffTextStops $staffTextStops,
    ) {
    }

    /** @return array<string, true> by the account's id */
    public function of(Uuid ...$accounts): array
    {
        return Dict\filter_keys(
            $this->pushTargets->inApp(...$accounts),
            fn (string $id): bool => $this->notificationPreferences->allows(Uuid::fromString($id), NotificationCategory::EventDay, NotificationChannel::Push),
        );
    }

    /**
     * @param list<StaffMember> $staff all on the one event
     *
     * @return array<string, ShiftNoticeRoute> by the entry's id
     */
    public function routes(Event $event, array $staff): array
    {
        $pushed = $this->of(...Vec\filter_nulls(Vec\map($staff, static fn (StaffMember $entry): ?Uuid => $entry->getAccount()?->getId())));
        $stopped = $this->staffTextStops->among($event, $staff);
        $routes = [];

        foreach ($staff as $entry) {
            $id = $entry->getId()->toRfc4122();
            $account = $entry->getAccount();
            $routes[$id] = match (true) {
                null !== $account && isset($pushed[$account->getId()->toRfc4122()]) => ShiftNoticeRoute::Push,
                null === $entry->getMobile() || null !== $entry->getContactsErasedAt() => ShiftNoticeRoute::None,
                isset($stopped[$id]) => ShiftNoticeRoute::Stopped,
                default => ShiftNoticeRoute::Text,
            };
        }

        return $routes;
    }

    public function route(StaffMember $entry): ShiftNoticeRoute
    {
        return $this->routes($entry->getEvent(), [$entry])[$entry->getId()->toRfc4122()];
    }

    public function routeOfRemoved(Event $event, ?Uuid $account, ?string $mobile): ShiftNoticeRoute
    {
        return match (true) {
            null !== $account && [] !== $this->of($account) => ShiftNoticeRoute::Push,
            null === $mobile => ShiftNoticeRoute::None,
            $this->staffTextStops->stoppedNumber($event, $mobile) => ShiftNoticeRoute::Stopped,
            default => ShiftNoticeRoute::Text,
        };
    }
}
