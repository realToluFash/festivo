<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Audience;

use App\Domain\Messaging\Interfaces\AudienceResolverInterface;
use App\Domain\Messaging\Interfaces\StaffReachInterface;
use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\User\Mail\AccountLanguage;
use App\Entity\Event;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Enum\NotificationAudienceKind;
use App\Enum\ShiftNoticeRoute;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

/**
 * A person on the staff is reached through the account they signed in to the app with (sc-4235), so a push delivery's recipient is that account, which push finds devices by. One push cannot reach is texted instead, the recipient then their roster entry, with its number as the address and the organisation's language (sc-96965). One taken off the roster is named by what the removal kept of them.
 */
final readonly class StaffAudienceResolver implements AudienceResolverInterface
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private AccountLanguage $accountLanguage,
        private StaffReachInterface $staffReach,
    ) {
    }

    public function kind(): NotificationAudienceKind
    {
        return NotificationAudienceKind::Staff;
    }

    public function resolve(Audience $audience, ?Uuid $after, int $limit): array
    {
        if (null !== $after) {
            return [];
        }

        $removed = self::removed($audience);

        if (null !== $removed) {
            $event = null === $audience->eventId ? null : $this->entityManager->find(Event::class, $audience->eventId);

            return match (null === $event ? ShiftNoticeRoute::None : $this->staffReach->routeOfRemoved($event, $removed['account'], $removed['mobile'])) {
                ShiftNoticeRoute::Push => null === $removed['account'] ? [] : [$removed['account']],
                ShiftNoticeRoute::Text => null === $removed['entry'] ? [] : [$removed['entry']],
                default => [],
            };
        }

        $entry = $this->entry($audience);

        if (null === $entry) {
            return [];
        }

        $account = $entry->getAccount();

        return match ($this->staffReach->route($entry)) {
            ShiftNoticeRoute::Push => null === $account ? [] : [$account->getId()],
            ShiftNoticeRoute::Text => [$entry->getId()],
            default => [],
        };
    }

    public function recipient(Audience $audience, Uuid $id): ?Recipient
    {
        $removed = self::removed($audience);

        if (null !== $removed) {
            if (null !== $removed['account'] && $removed['account']->equals($id)) {
                $account = $this->entityManager->find(User::class, $id);

                return null === $account ? null : new Recipient(NotificationAudienceKind::Staff, $account->getId(), $account->getName(), $this->accountLanguage->of($account), null);
            }

            $event = null === $audience->eventId ? null : $this->entityManager->find(Event::class, $audience->eventId);

            return null !== $event && null !== $removed['entry'] && $removed['entry']->equals($id) && null !== $removed['mobile']
                ? new Recipient(NotificationAudienceKind::Staff, $id, $removed['name'], $event->getOrganisation()->getLocale(), $removed['mobile'])
                : null;
        }

        $entry = $this->entry($audience);
        $account = $entry?->getAccount();

        if (null === $entry) {
            return null;
        }

        if (null !== $account && $account->getId()->equals($id)) {
            return new Recipient(NotificationAudienceKind::Staff, $account->getId(), $entry->getFullName(), $this->accountLanguage->of($account), null);
        }

        $mobile = $entry->getMobile();

        return $entry->getId()->equals($id) && null !== $mobile
            ? new Recipient(NotificationAudienceKind::Staff, $entry->getId(), $entry->getFullName(), $entry->getEvent()->getOrganisation()->getLocale(), $mobile)
            : null;
    }

    /** @return ?array{account: ?Uuid, entry: ?Uuid, mobile: ?string, name: string} */
    private static function removed(Audience $audience): ?array
    {
        if (!Iter\contains_key($audience->conditions, 'account')) {
            return null;
        }

        $kept = Type\shape([
            'account' => Type\nullable(Type\string()),
            'removed' => Type\optional(Type\nullable(Type\string())),
            'mobile' => Type\optional(Type\nullable(Type\string())),
            'name' => Type\optional(Type\string()),
        ])->coerce($audience->conditions);
        $entry = $kept['removed'] ?? null;

        return [
            'account' => null === $kept['account'] ? null : Uuid::fromString($kept['account']),
            'entry' => null === $entry ? null : Uuid::fromString($entry),
            'mobile' => $kept['mobile'] ?? null,
            'name' => $kept['name'] ?? '',
        ];
    }

    private function entry(Audience $audience): ?StaffMember
    {
        $id = $audience->only[0] ?? null;
        $eventId = $audience->eventId;

        if (null === $id || null === $eventId) {
            return null;
        }

        $entry = $this->entityManager->find(StaffMember::class, $id);

        return null !== $entry && $entry->getEvent()->getId()->equals($eventId) ? $entry : null;
    }
}
