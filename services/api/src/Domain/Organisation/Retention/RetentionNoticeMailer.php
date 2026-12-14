<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Retention;

use App\Domain\Organisation\Retention\Model\RunEvent;
use App\Domain\User\Mail\UserMailer;
use App\Entity\Organisation;
use App\Enum\AccountMail;
use App\Repository\MembershipRepository;
use DateTimeImmutable;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;

/** `retention_notice` (sc-30194): each Owner and Admin, a week before a run with events in it, told its instant in their own zone, its events, and how to hold one back; off Enterprise, that none can be and how to export each list first (sc-150569). */
final readonly class RetentionNoticeMailer
{
    public function __construct(
        private UserMailer $userMailer,
        private MembershipRepository $membershipRepository,
        private string $webOrigin,
    ) {
    }

    /** @param non-empty-list<RunEvent> $events */
    public function send(Organisation $organisation, int $periodDays, DateTimeImmutable $runAt, array $events, bool $holdable): void
    {
        $named = ['{organisation}' => $organisation->getName()];
        $link = Str\trim_right($this->webOrigin, '/') . '/app/settings/data-and-control/delete-guest-data';

        foreach ($this->membershipRepository->findAdministratorsIn($organisation) as $membership) {
            $administrator = $membership->getUser();
            $address = $administrator->getPrimaryEmailAddress()?->getAddress();

            if (null === $address) {
                continue;
            }

            $locale = $this->userMailer->localeFor($administrator);
            $instant = ['{instant}' => $this->userMailer->deadline($runAt, $administrator, $locale)];
            $count = Iter\count($events);

            $this->userMailer->send(AccountMail::RetentionNotice, $address, $locale, 'retentionNotice.subject', [
                $this->userMailer->line('retentionNotice.when', $locale, ['organisation' => $organisation->getName(), 'instant' => $instant['{instant}'], 'days' => $periodDays]),
                1 === $count
                    ? $this->userMailer->line('retentionNotice.eventsOne', $locale)
                    : $this->userMailer->line('retentionNotice.eventsMany', $locale, ['count' => $count]),
                ...Vec\map($events, fn (RunEvent $event): string => $this->userMailer->line('retentionNotice.event', $locale, [
                    '{event}' => $event->name,
                    '{day}' => $this->userMailer->day($event->endedAt, $administrator, $locale, year: true),
                ])),
                $this->userMailer->line('retentionNotice.what', $locale),
                ...$holdable
                    ? [$this->userMailer->line('retentionNotice.hold', $locale, $instant), $link]
                    : [$this->userMailer->line('retentionNotice.export', $locale)],
                '--',
                $this->userMailer->line('retentionNotice.footer', $locale, $named),
            ], $instant);
        }
    }
}
