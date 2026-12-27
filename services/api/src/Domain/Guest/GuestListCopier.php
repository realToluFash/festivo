<?php

declare(strict_types=1);

namespace App\Domain\Guest;

use App\Audit\Auditor;
use App\Domain\Guest\Link\InvitationLinks;
use App\Domain\Guest\Nigeria\PeopleInNigeria;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestGroup;
use App\Entity\User;
use App\Repository\GuestGroupRepository;
use Doctrine\ORM\EntityManagerInterface;

/** A duplicated event's guests as sc-1468 records them, names, contact details and companions, with no reply and nobody invited (sc-3656), inside the duplicator's transaction. */
final readonly class GuestListCopier
{
    public function __construct(
        private GuestListPages $guestListPages,
        private GuestGroupRepository $guestGroupRepository,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
    ) {
    }

    /**
     * A page of hosts at a time, each page's copies flushed before {@see GuestListPages} lets it go, so a list at the ceiling fits in a request's memory.
     *
     * @param array<string, GuestGroup> $groups the copy's groups by the original's group id, as {@see copyGroups} made them
     *
     * @return array{copied: int, nigerianMobiles: int} the guests copied, each once, their companions not counted; and those of them with a `+234` number
     */
    public function copy(Event $original, Event $copy, User $by, array $groups): array
    {
        $copied = 0;
        $nigerianMobiles = 0;

        foreach ($this->guestListPages->hosts($original) as $page) {
            $copiedHosts = [];

            foreach ($page['hosts'] as $guest) {
                $copiedGuest = Guest::listed($copy, (string) $guest->getFullName(), (string) $guest->getNameKey(), $guest->getEmail(), $guest->getMobile(), $by, InvitationLinks::token(), InvitationLinks::token());
                $group = $guest->getGroup();
                $copiedGuest->setGroup(null === $group ? null : $groups[$group->getId()->toRfc4122()] ?? null);
                $copiedHosts[$guest->getId()->toRfc4122()] = $copiedGuest;
                $this->added($copiedGuest, $by);
                ++$copied;
                $nigerianMobiles += PeopleInNigeria::isNigerian($guest->getMobile()) ? 1 : 0;
            }

            foreach ($page['companions'] as $guest) {
                $copiedHost = $copiedHosts[$guest->getHost()?->getId()->toRfc4122() ?? ''] ?? null;

                if (null !== $copiedHost) {
                    $this->added(Guest::companionOf($copiedHost, $guest->getFullName(), $guest->getNameKey(), $guest->getPosition(), $by), $by);
                }
            }

            $this->entityManager->flush();
        }

        return ['copied' => $copied, 'nigerianMobiles' => $nigerianMobiles];
    }

    /**
     * The original's groups, by name and with nobody in them until {@see copy} puts each copied guest in theirs (sc-3775).
     *
     * @return array<string, GuestGroup> the copy's groups by the original's group id
     */
    public function copyGroups(Event $original, Event $copy): array
    {
        $groups = [];

        foreach ($this->guestGroupRepository->findOnEvent($original) as $group) {
            $copied = new GuestGroup($copy, $group->getName(), $group->getNameKey());
            $this->entityManager->persist($copied);
            $groups[$group->getId()->toRfc4122()] = $copied;
        }

        return $groups;
    }

    private function added(Guest $guest, User $by): void
    {
        $this->entityManager->persist($guest);
        GuestAdder::recordAdded($this->auditor, $guest, $by);
    }
}
