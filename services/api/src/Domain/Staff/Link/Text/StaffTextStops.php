<?php

declare(strict_types=1);

namespace App\Domain\Staff\Link\Text;

use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Entity\Event;
use App\Entity\StaffMember;
use App\Enum\GuestChannel;
use Psl\Dict;
use Psl\Vec;

/** The people on the staff whose number stopped texts from the organisation, by keyword or by the switch (sc-3946, sc-3969): never texted their link (sc-77904). */
final readonly class StaffTextStops
{
    public function __construct(
        private GuestSuppressions $guestSuppressions,
    ) {
    }

    /**
     * @param list<StaffMember> $staff
     *
     * @return array<string, true> by the entry's id
     */
    public function among(Event $event, array $staff): array
    {
        $numbers = Vec\values(Dict\unique(Vec\filter_nulls(Vec\map($staff, static fn (StaffMember $entry): ?string => $entry->getMobile()))));
        $stopped = $this->guestSuppressions->among($event->getOrganisation()->getId(), GuestChannel::Texts, $numbers);
        $out = [];

        foreach ($staff as $entry) {
            $number = $entry->getMobile();

            if (null !== $number && isset($stopped[$number])) {
                $out[$entry->getId()->toRfc4122()] = true;
            }
        }

        return $out;
    }

    public function stoppedNumber(Event $event, string $number): bool
    {
        return [] !== $this->guestSuppressions->among($event->getOrganisation()->getId(), GuestChannel::Texts, [$number]);
    }
}
