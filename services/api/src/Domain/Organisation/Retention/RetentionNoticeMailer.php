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

/** `retention_notice` (sc-30194): each Owner and Admin, a week before a run with events in it, told its instant in their own zone, its events, and how to hold one back; off Enterprise, that none can be and how to export each list first (sc-150569). It says what of each event goes, and how an Owner keeps the staff records first (sc-206777), which hold nothing of the door (sc-210692). */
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
        $settings = Str\trim_right($this->webOrigin, '/') . '/app/settings/data-and-control';
        $guests = Iter\any($events, static fn (RunEvent $event): bool => $event->guests);
        $staff = Iter\any($events, static fn (RunEvent $event): bool => $event->isStaff());
        $staffing = Iter\any($events, static fn (RunEvent $event): bool => $event->staffing);
        $whatStaff = match (true) {
            Iter\any($events, static fn (RunEvent $event): bool => $event->service) => ['retentionNotice.whatStaffService'],
            $staffing => ['retentionNotice.whatStaff'],
            default => [],
        };
        [$subject, $when] = match (true) {
            !$staff => ['retentionNotice.subject', 'retentionNotice.when'],
            $guests => ['retentionNotice.subjectMixed', 'retentionNotice.whenMixed'],
            default => ['retentionNotice.subjectStaff', 'retentionNotice.whenStaff'],
        };

        foreach ($this->membershipRepository->findAdministratorsIn($organisation) as $membership) {
            $administrator = $membership->getUser();
            $address = $administrator->getPrimaryEmailAddress()?->getAddress();

            if (null === $address) {
                continue;
            }

            $locale = $this->userMailer->localeFor($administrator);
            $instant = ['{instant}' => $this->userMailer->deadline($runAt, $administrator, $locale)];
            $count = Iter\count($events);

            $this->userMailer->send(AccountMail::RetentionNotice, $address, $locale, $subject, [
                $this->userMailer->line($when, $locale, ['organisation' => $organisation->getName(), 'instant' => $instant['{instant}'], 'days' => $periodDays]),
                1 === $count
                    ? $this->userMailer->line('retentionNotice.eventsOne', $locale)
                    : $this->userMailer->line('retentionNotice.eventsMany', $locale, ['count' => $count]),
                ...Vec\flat_map($events, fn (RunEvent $event): array => [$this->userMailer->line(match (true) {
                    !$event->isStaff() => 'retentionNotice.event',
                    $event->guests => 'retentionNotice.eventBoth',
                    default => 'retentionNotice.eventStaff',
                }, $locale, [
                    '{event}' => $event->name,
                    '{day}' => $this->userMailer->day($event->endedAt, $administrator, $locale, year: true),
                ]), ...$event->door ? [$this->userMailer->line('retentionNotice.doorGone', $locale)] : [], ...$this->serviceReport($event, $locale)]),
                ...Vec\map(match (true) {
                    !$staff => ['retentionNotice.what'],
                    $guests => ['retentionNotice.whatMixed', ...$whatStaff, 'retentionNotice.gone'],
                    default => [...$whatStaff, 'retentionNotice.gone'],
                }, fn (string $key): string => $this->userMailer->line($key, $locale)),
                ...$holdable
                    ? [$this->userMailer->line('retentionNotice.hold', $locale, $instant), $settings . '/delete-guest-data']
                    : [$this->userMailer->line($guests ? 'retentionNotice.export' : 'retentionNotice.noHold', $locale)],
                ...match (true) {
                    !$staffing => [],
                    $membership->getRole()->isOwner() => [$this->userMailer->line('retentionNotice.exportStaffOwner', $locale, $instant), $settings . '/export'],
                    default => [$this->userMailer->line('retentionNotice.exportStaffAdmin', $locale, [...$named, ...$instant])],
                },
                '--',
                $this->userMailer->line('retentionNotice.footer', $locale, $named),
            ], $instant);
        }
    }

    /** @return list<string> how to keep the names in an event's service report, on the event's own line, since each has its own (sc-207713) */
    private function serviceReport(RunEvent $event, string $locale): array
    {
        return match (true) {
            !$event->service => [],
            $event->serviceReport => [
                $this->userMailer->line('retentionNotice.serviceReport', $locale),
                Str\trim_right($this->webOrigin, '/') . '/app/events/' . $event->id . '/how-service-went',
            ],
            default => [$this->userMailer->line('retentionNotice.noServiceReport', $locale)],
        };
    }
}
