<?php

declare(strict_types=1);

namespace App\Domain\Guest\Import;

use App\Audit\Auditor;
use App\Doctrine\BulkInserter;
use App\Domain\Billing\Interfaces\BillingReadOnlyInterface;
use App\Domain\Billing\Interfaces\HardLimitsInterface;
use App\Domain\Guest\Group\GuestGroupEditor;
use App\Domain\Guest\GuestAdder;
use App\Domain\Guest\GuestEditor;
use App\Domain\Guest\GuestListPublisher;
use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\GuestRules;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Guest\Model\ImportedRow;
use App\Domain\Guest\Model\NewGuest;
use App\Domain\Guest\Nigeria\CountOnLargeAdd;
use App\Domain\Guest\Nigeria\PeopleInNigeria;
use App\Entity\AuditEntry;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestGroup;
use App\Entity\GuestNeed;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\GuestSource;
use App\Enum\NeedKind;
use App\Http\AfterResponse;
use App\Http\Exception\ApiException;
use App\Http\IdempotencyKey;
use App\Repository\GuestRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/**
 * A spreadsheet import, every row or none, under the event's lock (sc-3781). While the organisation is read-only an event that is not live takes none of it, before anything else is checked (sc-3937). A bad row is refused first, keyed by its file row; then a row to create that now matches a guest by email or mobile, or an earlier row to create, as `rows.<n>.listed`; a group is settled only for a row to create or a guest who has none; then the plan's people per event and the ceiling for the import as a whole (sc-3930). Update their details only adds what the guest has not got, and only to a guest of this event. Nothing touches the suppression list (sc-3969): an address on it stays on it. A row matches a listed guest by email, ignoring case, or by mobile number, never by a name alone (sc-1468). Created is answered as created: the live update to other open lists goes after the answer (sc-127076).
 */
final readonly class GuestImporter
{
    public const string IMPORTED = 'guests.imported';

    private const int BATCH = 500;

    public function __construct(
        private GuestRepository $guestRepository,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private GuestListPublisher $guestListPublisher,
        private GuestAdder $guestAdder,
        private GuestNeedsRecord $guestNeedsRecord,
        private GuestGroupEditor $guestGroupEditor,
        private GuestRules $guestRules,
        private HardLimitsInterface $hardLimits,
        private BillingReadOnlyInterface $billingReadOnly,
        private AfterResponse $afterResponse,
        private GuestImports $guestImports,
        private BulkInserter $bulkInserter,
        private CountOnLargeAdd $countOnLargeAdd,
        private ClockInterface $clock,
    ) {
    }

    /**
     * @param non-empty-list<ImportedRow>                                                                             $rows
     * @param array{file: ?string, source: GuestSource, read: int, fixed: int, skipped: int, dropped: int, kept: int} $counts what the host decided on the device, for the audit entry and the run (sc-3783)
     * @param IdempotencyKey                                                                                          $sent   kept with what was created, in the same transaction, so a created import is never without its key
     *
     * @return array{created: list<string>, updated: int}
     */
    public function import(Event $event, array $rows, array $counts, User $by, IdempotencyKey $sent): array
    {
        $nigerianMobiles = 0;
        $done = $this->entityManager->wrapInTransaction(function () use ($event, $rows, $counts, $by, $sent, &$nigerianMobiles): array {
            $this->entityManager->refresh($event, LockMode::PESSIMISTIC_WRITE);
            $this->billingReadOnly->requireNewWorkOn($event);
            $listed = $this->guestRepository->findContactsOnList($event);
            $creatingContacts = ['emails' => [], 'mobiles' => []];
            $violations = [];
            $updates = [];
            $creating = [];

            foreach ($rows as $row) {
                if (null !== $row->update) {
                    $guest = $this->guestRepository->findHostOn($event, $row->update);

                    if (null === $guest) {
                        $violations[] = $this->rowRefused(
                            $row,
                            'update',
                            'validation.guest_import_update_gone',
                            ErrorCode::ValidationFailed,
                        );
                        continue;
                    }

                    $updates[] = [$row, $guest];
                    continue;
                }

                if (self::matches($listed, $row->guest) || self::matches($creatingContacts, $row->guest)) {
                    $violations[] = $this->rowRefused(
                        $row,
                        'listed',
                        'validation.guest_import_listed',
                        ErrorCode::GuestAlreadyListed,
                    );
                }

                $creatingContacts = self::noted($creatingContacts, $row->guest);
                $creating[] = $row;
            }

            $groups = [];
            $settled = [];
            $grouping = [
                ...$creating,
                ...Vec\map(
                    Vec\filter($updates, static fn (array $update): bool => null === $update[1]->getGroup()),
                    static fn (array $update): ImportedRow => $update[0],
                ),
            ];

            foreach ($grouping as $row) {
                $choice = $row->guest->group;

                if (null === $choice) {
                    continue;
                }

                $key = null !== $choice->id ? 'id ' . $choice->id : 'name ' . GuestGroupEditor::key($choice->name ?? '');

                try {
                    $settled[$key] ??= $this->guestGroupEditor->settle($event, $choice, $by);
                    $groups[$row->row] = $settled[$key];
                } catch (ApiException $refused) {
                    if (ErrorCode::ValidationFailed !== $refused->errorCode) {
                        throw $refused;
                    }

                    $violations = [
                        ...$violations,
                        ...Vec\map($refused->violations, static fn (array $violation): array => [
                            ...$violation,
                            'propertyPath' => "rows.{$row->row}.group",
                        ]),
                    ];
                }
            }

            if ([] !== $violations) {
                throw ApiException::validation($violations);
            }

            $companionsAdded = Dict\from_entries(Vec\map($updates, fn (array $update): array => [
                $update[0]->row,
                $this->companionsAdded($update[1], $update[0]->guest),
            ]));
            $this->hardLimits->requirePeopleRoom(
                $event,
                Math\sum(Vec\map(
                    $creating,
                    static fn (ImportedRow $row): int => 1 + Iter\count($row->guest->companions),
                )) + Math\sum(Vec\values($companionsAdded)),
            );

            $nigerianMobiles =
                Iter\count(Vec\filter($creating, static fn (ImportedRow $row): bool => PeopleInNigeria::isNigerian($row->guest->mobile)))
                + Iter\count(Vec\filter($updates, static fn (array $update): bool => null === $update[1]->getMobile() && PeopleInNigeria::isNigerian($update[0]->guest->mobile)));
            $updated = Iter\count(Vec\filter($updates, fn (array $update): bool => $this->update(
                $update[1],
                $update[0]->guest,
                $groups[$update[0]->row] ?? null,
                $companionsAdded[$update[0]->row] ?? 0,
                $by,
                $counts['source'],
            )));

            $created = [];

            foreach (Vec\chunk($creating, self::BATCH) as $batch) {
                foreach ($batch as $row) {
                    $created[] = $this->guestAdder
                        ->listWithin($event, $row->guest, $groups[$row->row] ?? null, $by, $counts['source'])
                        ->getId()
                        ->toRfc4122();
                }

                $this->letGo();
            }

            $this->auditor->record(
                self::IMPORTED,
                'Event',
                $event->getId(),
                Actor::User,
                $by->getId(),
                $by->getName(),
                [
                    ...(GuestSource::Pasted === $counts['source'] ? ['source' => [null, GuestSource::Pasted->value]] : []),
                    'created' => [null, Iter\count($created)],
                    'updated' => [null, $updated],
                    'fixed' => [null, $counts['fixed']],
                    'skipped' => [null, $counts['skipped']],
                    'dropped' => [null, $counts['dropped']],
                    'kept' => [null, $counts['kept']],
                ],
            );
            $this->guestImports->keep(
                $event,
                $by,
                $sent,
                $counts['file'],
                ['read' => $counts['read'], 'fixed' => $counts['fixed'], 'leftOut' => $counts['skipped'] + $counts['dropped'] + $counts['kept']],
                ['created' => $created, 'updated' => $updated],
            );
            $this->entityManager->flush();

            return ['created' => $created, 'updated' => $updated];
        });

        $this->afterResponse->defer(fn () => $this->publish($event->getId()));
        $this->countOnLargeAdd->added($nigerianMobiles);

        return $done;
    }

    /** Once the host has their answer, which nothing here can change (sc-127076), and with the import's memory given back first: reading a list at the ceiling needs the room. */
    private function publish(Uuid $eventId): void
    {
        $this->entityManager->clear();
        \gc_collect_cycles();
        \gc_mem_caches();
        $event = $this->entityManager->find(Event::class, $eventId);

        if (null !== $event) {
            $this->guestListPublisher->publishChanged($event);
        }
    }

    /** @param array{emails: array<string, true>, mobiles: array<string, true>} $contacts */
    private static function matches(array $contacts, NewGuest $new): bool
    {
        return
            null !== $new->email
            && isset($contacts['emails'][Str\lowercase($new->email)])
            || null !== $new->mobile
            && isset($contacts['mobiles'][$new->mobile])
        ;
    }

    /**
     * @param array{emails: array<string, true>, mobiles: array<string, true>} $contacts
     *
     * @return array{emails: array<string, true>, mobiles: array<string, true>}
     */
    private static function noted(array $contacts, NewGuest $new): array
    {
        if (null !== $new->email) {
            $contacts['emails'][Str\lowercase($new->email)] = true;
        }

        if (null !== $new->mobile) {
            $contacts['mobiles'][$new->mobile] = true;
        }

        return $contacts;
    }

    /** Writes what is held so far, the new people, their needs and the audit entries many rows to a statement, so a file at the row limit is answered in time (sc-134129); then lets go of them, so it fits in a request's memory. The event, the host and the groups stay held. */
    private function letGo(): void
    {
        $this->bulkInserter->insertHeld([Guest::class, GuestNeed::class, AuditEntry::class]);
        $held = $this->entityManager->getUnitOfWork()->getIdentityMap();

        foreach ([Guest::class, GuestNeed::class, AuditEntry::class] as $class) {
            foreach ($held[$class] ?? [] as $entity) {
                $this->entityManager->detach($entity);
            }
        }
    }

    private function companionsAdded(Guest $guest, NewGuest $new): int
    {
        return Math\maxva(
            0,
            Iter\count($new->companions) - Iter\count($this->guestRepository->findCompanionsOf($guest)),
        );
    }

    private function update(Guest $guest, NewGuest $new, ?GuestGroup $group, int $companionsAdded, User $by, GuestSource $source): bool
    {
        $fields = [];

        if (null === $guest->getEmail() && null !== $new->email) {
            $guest->setEmail($new->email);
            $fields[] = 'email';
        }

        if (null === $guest->getMobile() && null !== $new->mobile) {
            $guest->setMobile($new->mobile, $this->clock->now());
            $fields[] = 'mobile';
        }

        if (null === $guest->getGroup() && null !== $group) {
            $guest->setGroup($group);
            $fields[] = 'group';
        }

        if ($companionsAdded > 0) {
            $held = Iter\count($this->guestRepository->findCompanionsOf($guest));

            foreach (Vec\range(1, $companionsAdded) as $place) {
                $companion = Guest::companionOf($guest, null, null, $held + $place, $by);
                $this->entityManager->persist($companion);
                GuestAdder::recordAdded($this->auditor, $companion, $by, $source);
            }

            $fields[] = 'companions';
        }

        $needsChanged =
            null !== $new->needs && $this->guestNeedsRecord->write($guest, $this->withAdded($guest, $new->needs), $by);

        if ([] === $fields) {
            return $needsChanged;
        }

        $guest->raiseVersion();
        $this->auditor->record(
            GuestEditor::UPDATED,
            'Guest',
            $guest->getId(),
            Actor::User,
            $by->getId(),
            $by->getName(),
            Dict\from_keys($fields, static fn (string $_): array => [null, null]),
        );

        return true;
    }

    private function withAdded(Guest $guest, GuestNeeds $file): GuestNeeds
    {
        $had = $this->guestNeedsRecord->of([$guest])[$guest->getId()->toRfc4122()];
        $codes = Dict\from_entries(Vec\map(NeedKind::cases(), static fn (NeedKind $kind): array => [
            $kind->value,
            Vec\filter(
                $kind->codes(),
                static fn (string $code): bool => Iter\contains($had->codesOf($kind), $code) || Iter\contains($file->codesOf($kind), $code),
            ),
        ]));

        return new GuestNeeds($codes, $had->others, $had->note ?? $file->note);
    }

    /** @return array{propertyPath: string, message: string, code: string} */
    private function rowRefused(ImportedRow $row, string $field, string $key, ErrorCode $code): array
    {
        return [
            ...$this->guestRules->violation($field, $key),
            'propertyPath' => "rows.{$row->row}.{$field}",
            'code' => $code->value,
        ];
    }
}
