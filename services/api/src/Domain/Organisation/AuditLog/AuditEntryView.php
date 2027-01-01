<?php

declare(strict_types=1);

namespace App\Domain\Organisation\AuditLog;

use App\Domain\Billing\Cancellation\CancellationShelf;
use App\Domain\Billing\Catalogue\Model\Allowance;
use App\Domain\Billing\Credits\CreditCorrections;
use App\Domain\Billing\StatusChangeEffects;
use App\Domain\Billing\Support\SupportOverrides;
use App\Domain\Guest\Import\GuestImporter;
use App\Domain\Guest\Reply\GuestAskAgain;
use App\Domain\Guest\TheirData\GuestErasures;
use App\Domain\Guest\TheirData\TheirDataExports;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\Organisation\Retention\GuestDataRetentions;
use App\Domain\Organisation\Roles\SeededRoleLabels;
use App\Domain\Service\ServiceQueues;
use App\Domain\Service\ServingPlaceNames;
use App\Domain\User\Mail\UserMailer;
use App\Entity\AuditEntry;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\AuditType;
use App\Enum\CatalogueLimit;
use App\Enum\GuestSource;
use App\Enum\Plan;
use App\Enum\SeatSource;
use App\Enum\SeededRole;
use App\Locale\LocaleNumbers;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use IntlDateFormatter;
use IntlDatePatternGenerator;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

final readonly class AuditEntryView
{
    /** Ids, coordinates, file keys and internal stamps: recorded for the trail, never a change a reader is shown (sc-611, #74875). */
    public const array UNSHOWN_FIELDS = ['deletedAt', 'export', 'eventId', 'membershipId', 'userId', 'organisation', 'user', 'claimant', 'duplicatedFrom', 'startedFrom', 'newOwnerRoleId', 'owner', 'venueCoordinates', 'photo', 'handedTo', 'events', 'protocol', 'test', 'duringEvent', 'messagesStoppedAt', 'askedBy', 'decidedBy', 'creditLine', CancellationShelf::CASE, CancellationShelf::RECORD];

    /** What an entry records beside any change, each a row of its own and in this order: an export's format, filters and count, a plan change's reason (sc-76228), the section and table a queue change was made in (sc-36033). */
    private const array RECORDED = [
        AuditType::EXPORTED => ['format', 'filters', 'rows'],
        PlanChanger::CHANGED => ['reason'],
        SupportOverrides::ADDED => ['endsOn', 'reason'],
        SupportOverrides::ENDED => ['reason'],
        TheirDataExports::EXPORTED => ['guestRecords', 'eventsCovered'],
        TheirDataExports::DOWNLOADED => ['guestRecords'],
        GuestErasures::ERASED => ['guestRecords', 'eventsCovered'],
        ServiceQueues::MOVED => ['section', 'table'],
        ServiceQueues::BUILT => ['section'],
        GuestDataRetentions::HELD => ['event', 'reason'],
        GuestDataRetentions::RELEASED => ['event', 'reason'],
        GuestDataRetentions::RAN => ['eventCount', 'guestCount', 'staffingEventCount'],
    ];

    /** What every support credit correction records beside its amount and balance: the asker's reason, and a decline's own (sc-169428). */
    private const array CREDIT_RECORDED = ['reason', 'declinedBecause'];

    /** The filters in the order their menu buttons stand. */
    private const array FILTERS = ['person', 'type', 'event'];

    private const string GUEST = 'Guest';

    private const string DISH = 'Dish';

    private const string DAY = '/^\\d{4}-\\d{2}-\\d{2}$/';

    private const array FORMATS = ['csv', 'jsonl'];

    private const array ROLE_FIELDS = ['role', 'roleId'];

    /** A code that means something else in one action than in the rest, so it reads from audit.value.* under a name of its own there: an organisation's active is not a member's access (sc-121466). */
    private const array OWN_WORDS = [
        StatusChangeEffects::CHANGED => ['active' => 'billing_active'],
        GuestAskAgain::CHOSEN => ['never' => 'ask_again_never'],
    ];

    /** A day the field records as Y-m-d, written for the reader's language with its year: a guest's ask again (sc-1363), a course's choose-by date (sc-170306). */
    private const array DAY_FIELDS = ['askAgain', 'chooseBy'];

    /** A count of days the field records as an int, read as the screen names it: guest data's period, whose null is Off (sc-30194, #144165). */
    private const array DAYS_FIELDS = ['periodDays'];

    private const array CODED_FIELDS = ['role', 'roleId', 'status', 'membershipStatus', 'suspension', 'type', 'addressKind', 'plan', 'requestLink', 'onlyOurs', 'outcome', 'path', 'signedInWith', 'askAgain'];

    private const string STORAGE_FIELD = 'override.limit.' . CatalogueLimit::StorageBytes->value;

    private const string UUID = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/';

    private const string INSTANT = '/^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?(Z|[+-]\\d{2}:\\d{2})$/';

    public function __construct(
        private TranslatorInterface $translator,
        private UserMailer $userMailer,
        private Connection $connection,
        private SeededRoleLabels $seededRoleLabels,
        private ServingPlaceNames $servingPlaceNames,
        private LocaleNumbers $localeNumbers,
    ) {
    }

    /** @return list<array<string, mixed>> */
    public function shown(User $reader, string $locale, AuditEntry ...$entries): array
    {
        $context = $this->context(...$entries);

        return Vec\map($entries, function (AuditEntry $entry) use ($context, $reader, $locale): array {
            [$day, $time] = UserMailer::dayAndTime($entry->getOccurredAt(), $reader);

            return [
                'id' => $entry->getId()->toRfc4122(),
                'at' => $entry->getOccurredAt()->format('Y-m-d\TH:i:s\Z'),
                'day' => $day,
                'time' => $time,
                'when' => $this->userMailer->stamp($entry->getOccurredAt(), $reader, $locale),
                ...$this->facts($entry, $context, $locale, $reader),
                'assistantProposedIn' => $entry->getAssistantProposedIn()?->toRfc4122(),
            ];
        });
    }

    /** @return list<array<string, ?string>> */
    public function exported(string $locale, AuditEntry ...$entries): array
    {
        $context = $this->context(...$entries);

        return Vec\map($entries, function (AuditEntry $entry) use ($context, $locale): array {
            $facts = $this->facts($entry, $context, $locale);
            $who = Type\shape(['kind' => Type\string(), 'name' => Type\nullable(Type\string()), 'email' => Type\nullable(Type\string())])->coerce($facts['who']);
            $on = Type\nullable(Type\shape(['name' => Type\string(), 'eventId' => Type\nullable(Type\string()), 'gone' => Type\bool()], true))->coerce($facts['on']);

            return [
                'occurred_at' => $entry->getOccurredAt()->format('Y-m-d\TH:i:s\Z'),
                'type' => Type\string()->coerce($facts['type']),
                'type_name' => $this->translator->trans('audit.type.' . Type\string()->coerce($facts['type']), [], 'messages', $locale),
                'action' => $entry->getAction(),
                'what' => Type\string()->coerce($facts['what']),
                'who' => $this->whoName($who['kind'], $who['name'], $locale),
                'who_email' => $who['email'],
                'on' => match (true) {
                    null === $on => null,
                    $on['gone'] => $this->translator->trans('audit.gone', ['name' => $on['name']], 'messages', $locale),
                    default => $on['name'],
                },
                'changes' => Str\join([
                    ...Type\vec(Type\string())->coerce($facts['changes']),
                    ...Vec\map(
                        Type\vec(Type\shape(['label' => Type\string(), 'value' => Type\string()]))->coerce($facts['recorded']),
                        fn (array $row): string => $this->translator->trans('audit.filter.pair', ['field' => $row['label'], 'value' => $row['value']], 'messages', $locale),
                    ),
                ], '; '),
                'network_address' => Type\nullable(Type\string())->coerce($facts['address']),
                'device' => Type\nullable(Type\string())->coerce($facts['device']),
                'reference' => Type\string()->coerce($facts['reference']),
                'assistant_proposed_in' => $entry->getAssistantProposedIn()?->toRfc4122(),
            ];
        });
    }

    /** @return list<string> the export's columns, in order; the last names the assistant's interaction when it proposed the change (sc-3985) */
    public static function columns(): array
    {
        return ['occurred_at', 'type', 'type_name', 'action', 'what', 'who', 'who_email', 'on', 'changes', 'network_address', 'device', 'reference', 'assistant_proposed_in'];
    }

    public function whoName(string $kind, ?string $name, string $locale): string
    {
        return match ($kind) {
            'support' => $this->translator->trans('audit.who.support', [], 'messages', $locale),
            'system' => $this->translator->trans('audit.who.system', [], 'messages', $locale),
            default => $name ?? '',
        };
    }

    /**
     * @param array{emails: array<string, ?string>, live: array<string, true>, guests: array<string, ?string>, dishes: array<string, ?string>, organisations: array<string, string>, roles: array<string, string>} $context
     *
     * @return array<string, mixed>
     */
    private function facts(AuditEntry $entry, array $context, string $locale, ?User $reader = null): array
    {
        $type = AuditType::of($entry->getAction()) ?? AuditType::Organisation;
        $actorId = $entry->getActorId()?->toRfc4122();
        $eventId = $entry->getEventId()?->toRfc4122();
        $whereFrom = $type->showsWhereFrom();
        $guestGone = self::GUEST === $entry->getSubjectType() && !Iter\contains_key($context['guests'], $entry->getSubjectId()->toRfc4122());
        $target = self::GUEST === $entry->getSubjectType() ? $context['guests'][$entry->getSubjectId()->toRfc4122()] ?? null : $entry->getTarget();

        $action = $entry->getAction();
        $what = 'audit.what.' . match ([$action, $entry->getChanges()['source'][1] ?? null]) {
            [GuestImporter::IMPORTED, GuestSource::Pasted->value] => 'guests.imported.pasted',
            ['seating.guest_moved', SeatSource::PastedList->value] => 'seating.guest_moved.list',
            default => $action,
        };

        return [
            'who' => match ($entry->getActorType()) {
                Actor::User => [
                    'kind' => 'person',
                    'name' => $entry->getActorLabel(),
                    'email' => null === $actorId ? null : $context['emails'][$actorId] ?? null,
                ],
                Actor::Agent => ['kind' => 'support', 'name' => null, 'email' => null],
                Actor::System, Actor::ApiClient => ['kind' => 'system', 'name' => null, 'email' => null],
            },
            'what' => $this->translator->trans($what, [
                'target' => match (true) {
                    $guestGone => $this->translator->trans('audit.a_guest', [], 'messages', $locale),
                    default => $target ?? $this->translator->trans('audit.unnamed', [], 'messages', $locale),
                },
                'event' => $entry->getEventName() ?? $this->translator->trans('audit.unnamed', [], 'messages', $locale),
                'organisation' => $context['organisations'][$entry->getOrganisationId()?->toRfc4122() ?? ''] ?? $this->translator->trans('audit.unnamed', [], 'messages', $locale),
                'credits' => $entry->getChanges()['credits'][1] ?? 0,
            ], 'messages', $locale),
            'on' => $this->on($entry, $type, $guestGone, $target, $context, $locale),
            'changes' => $guestGone ? [] : $this->changes($entry, $context['roles'], $locale, $reader),
            'recorded' => $this->recorded($entry, $locale),
            'type' => $type->value,
            'action' => $entry->getAction(),
            'address' => $whereFrom ? $entry->getIp() : null,
            'device' => $whereFrom && null !== $entry->getUserAgent() ? $this->userMailer->named($entry->getUserAgent(), $locale) : null,
            'reference' => $entry->getCorrelationId() ?? $entry->getId()->toRfc4122(),
        ];
    }

    /**
     * What an entry was done to and where that is seen (sc-71986): a guest opens the guest, an organisation's dish the Menu library, an entry of an event's section that section, any other the event. A guest's name is read while they are still on an event that is not deleted, since an entry never records it.
     *
     * @param array{emails: array<string, ?string>, live: array<string, true>, guests: array<string, ?string>, dishes: array<string, ?string>, organisations: array<string, string>, roles: array<string, string>} $context
     *
     * @return ?array{name: string, eventId: ?string, gone: bool, kind: string, section: ?string, guestId: ?string}
     */
    private function on(AuditEntry $entry, AuditType $type, bool $guestGone, ?string $target, array $context, string $locale): ?array
    {
        $eventId = $entry->getEventId()?->toRfc4122();
        $live = null !== $eventId && Iter\contains_key($context['live'], $eventId);
        $unnamed = $this->translator->trans('audit.unnamed', [], 'messages', $locale);
        $subjectId = $entry->getSubjectId()->toRfc4122();

        return match (true) {
            $guestGone => ['name' => $this->translator->trans('audit.a_guest_on', [], 'messages', $locale), 'eventId' => null, 'gone' => true, 'kind' => 'guest', 'section' => null, 'guestId' => null],
            self::GUEST === $entry->getSubjectType() => ['name' => $target ?? $unnamed, 'eventId' => $live ? $eventId : null, 'gone' => !$live, 'kind' => 'guest', 'section' => null, 'guestId' => $live ? $subjectId : null],
            self::DISH === $entry->getSubjectType() => ['name' => $entry->getTarget() ?? $unnamed, 'eventId' => null, 'gone' => !Iter\contains_key($context['dishes'], $subjectId), 'kind' => 'dish', 'section' => null, 'guestId' => null],
            null === $eventId => null,
            $type->isAnEventSection() => [
                'name' => $this->translator->trans('audit.on_section', [
                    'event' => $entry->getEventName() ?? $unnamed,
                    'section' => $this->translator->trans('audit.type.' . $type->value, [], 'messages', $locale),
                ], 'messages', $locale),
                'eventId' => $live ? $eventId : null,
                'gone' => !$live,
                'kind' => 'section',
                'section' => $type->value,
                'guestId' => null,
            ],
            default => ['name' => $entry->getEventName() ?? $unnamed, 'eventId' => $live ? $eventId : null, 'gone' => !$live, 'kind' => 'event', 'section' => null, 'guestId' => null],
        };
    }

    /**
     * @param array<string, string> $roles role id => the role it was seeded as
     *
     * @return list<string> "Everyone needs two-factor: Off → On", one per shown field that changed and has a name in audit.field.*
     */
    private function changes(AuditEntry $entry, array $roles, string $locale, ?User $reader): array
    {
        if (Iter\contains(AuditType::CREATES_OR_REMOVES, $entry->getAction())) {
            return [];
        }

        $moved = self::creditMoved($entry->getAction());

        if (null !== $moved) {
            return [$this->balance($entry, $moved, $locale)];
        }

        $lines = [];

        $recorded = self::RECORDED[$entry->getAction()] ?? [];

        foreach ($entry->getChanges() as $field => [$before, $after]) {
            $name = Iter\contains(self::UNSHOWN_FIELDS, $field) || Iter\contains($recorded, $field) ? null : $this->fieldName($field, $locale);

            if (null === $name) {
                continue;
            }

            $was = $this->value($entry->getAction(), $field, $before, $roles, $locale, $reader);
            $now = $this->value($entry->getAction(), $field, $after, $roles, $locale, $reader);

            if (null === $was || null === $now || $was === $now) {
                continue;
            }

            $lines[] = $this->translator->trans('audit.change', [
                'field' => $name,
                'before' => $was,
                'after' => $now,
            ], 'messages', $locale);
        }

        return $lines;
    }

    /** @return ?bool null for an entry that is not a credit correction; whether its balance moved follows the action, since a balance below 0 is recorded as [0, 0] (sc-169428) */
    private static function creditMoved(string $action): ?bool
    {
        foreach (CreditCorrections::ACTIONS as $actions) {
            foreach ($actions as $happened => $recorded) {
                if ($recorded === $action) {
                    return Iter\contains(['applied', 'approved'], $happened);
                }
            }
        }

        return null;
    }

    /** "Balance 96 → 596", or "Balance 96, unchanged" */
    private function balance(AuditEntry $entry, bool $moved, string $locale): string
    {
        $balance = $entry->getChanges()['balance'] ?? [0, 0];

        return $moved
            ? $this->translator->trans('audit.credits.balance_moved', ['before' => $balance[0], 'after' => $balance[1]], 'messages', $locale)
            : $this->translator->trans('audit.credits.balance_kept', ['balance' => $balance[0]], 'messages', $locale);
    }

    private function fieldName(string $field, string $locale): ?string
    {
        $key = 'audit.field.' . $field;
        $named = $this->translator->trans($key, [], 'messages', $locale);

        return $named !== $key ? $named : null;
    }

    /** @return list<array{label: string, value: string}> */
    private function recorded(AuditEntry $entry, string $locale): array
    {
        $changes = $entry->getChanges();
        $rows = [];

        foreach (self::RECORDED[$entry->getAction()] ?? (null === self::creditMoved($entry->getAction()) ? [] : self::CREDIT_RECORDED) as $field) {
            if (!Iter\contains_key($changes, $field)) {
                continue;
            }

            [$before, $after] = $changes[$field];
            $value = $after ?? $before;
            $words = match ($field) {
                'format' => \is_string($value) ? $this->format($value, $locale) : null,
                'filters' => $this->filters(\is_array($value) ? $value : [], $locale),
                'rows', 'guestRecords', 'eventsCovered' => \is_int($value) ? $this->translator->trans('audit.entries', ['count' => $value], 'messages', $locale) : null,
                'eventCount', 'guestCount', 'staffingEventCount' => \is_int($value) ? $this->localeNumbers->decimal($value, locale: $locale) : null,
                'table' => $this->servingPlaceNames->named($value, $locale),
                'endsOn' => \is_string($value) && Regex\matches($value, self::DAY) ? $this->day($value, $locale, 'yMMMd') : null,
                default => \is_string($value) && '' !== Str\trim($value) ? $value : null,
            };

            if (null !== $words) {
                $rows[] = ['label' => $this->fieldName($field, $locale) ?? $field, 'value' => $words];
            }
        }

        return $rows;
    }

    /** CSV or JSON Lines, as the export dialog names them; a format it does not offer reads as recorded. */
    private function format(string $format, string $locale): string
    {
        return Iter\contains(self::FORMATS, $format) ? $this->translator->trans('audit.format.' . $format, [], 'messages', $locale) : $format;
    }

    /** @param array<array-key, mixed> $filters as an export recorded them: "Person: Priya Shah · Type: Event access · Dates: Nov 1 to …", or None */
    private function filters(array $filters, string $locale): string
    {
        $pair = fn (string $filter, string $value): string => $this->translator->trans('audit.filter.pair', [
            'field' => $this->translator->trans('audit.filter.' . $filter, [], 'messages', $locale),
            'value' => $value,
        ], 'messages', $locale);
        $words = [];

        foreach (self::FILTERS as $filter) {
            $value = $filters[$filter] ?? null;

            if (\is_string($value) && '' !== $value) {
                $words[] = $pair($filter, 'type' === $filter && null !== AuditType::tryFrom($value) ? $this->translator->trans('audit.type.' . $value, [], 'messages', $locale) : $value);
            }
        }

        $from = $filters['from'] ?? null;
        $to = $filters['to'] ?? null;

        if ((\is_string($from) && '' !== $from) || (\is_string($to) && '' !== $to)) {
            $words[] = $pair('dates', $this->translator->trans('audit.filter.range', [
                'from' => $this->day($from, $locale),
                'to' => $this->day($to, $locale),
            ], 'messages', $locale));
        }

        return [] === $words ? $this->translator->trans('audit.value.none', [], 'messages', $locale) : Str\join($words, ' · ');
    }

    /** "Nov 1", as the Dates button shows a day in the reader's language, so English is not en_GB's "1 Nov"; an open end reads "…". */
    private function day(mixed $day, string $locale, string $skeleton = 'MMMd'): string
    {
        if (!\is_string($day) || '' === $day) {
            return $this->translator->trans('audit.filter.open_end', [], 'messages', $locale);
        }

        if (!Regex\matches($day, self::DAY)) {
            return $day;
        }

        $dates = Str\replace($locale, '-', '_');
        $pattern = new IntlDatePatternGenerator($dates)->getBestPattern($skeleton) ?: 'MMM d';

        return IntlDateFormatter::create($dates, IntlDateFormatter::NONE, IntlDateFormatter::NONE, 'UTC', null, $pattern)?->format(new DateTimeImmutable($day . 'T12:00:00Z')) ?: $day;
    }

    /**
     * @param array<string, string> $roles
     *
     * @return ?string null for a value no reader could make sense of, such as another record's id; a role since removed reads as none
     */
    private function value(string $action, string $field, mixed $value, array $roles, string $locale, ?User $reader): ?string
    {
        $isRole = Iter\contains(self::ROLE_FIELDS, $field);
        $coded = Iter\contains(self::CODED_FIELDS, $field);

        return match (true) {
            Iter\contains(self::DAYS_FIELDS, $field) => \is_int($value) ? $this->translator->trans('audit.value.days', ['count' => $value], 'messages', $locale) : $this->translator->trans('audit.value.off', [], 'messages', $locale),
            null === $value, '' === $value, [] === $value => $this->translator->trans('audit.value.none', [], 'messages', $locale),
            true === $value => $this->translator->trans('audit.value.on', [], 'messages', $locale),
            false === $value => $this->translator->trans('audit.value.off', [], 'messages', $locale),
            self::STORAGE_FIELD === $field && \is_int($value) => $this->localeNumbers->size($value, $locale),
            Allowance::UNLIMITED === $value && Str\starts_with($field, 'override.limit.') => $this->translator->trans('audit.value.unlimited', [], 'messages', $locale),
            \is_int($value), \is_float($value) => (string) $value,
            ServiceQueues::BUILT === $action && 'order' === $field && \is_array($value) => Str\join(Vec\map($value, fn (mixed $place): string => $this->servingPlaceNames->named($place, $locale) ?? ''), ', '),
            \is_string($value) && Regex\matches($value, self::UUID) && $isRole => $this->role($roles[$value] ?? null, $locale),
            \is_string($value) && Regex\matches($value, self::UUID) => null,
            \is_string($value) && Regex\matches($value, self::INSTANT) => $this->instant(new DateTimeImmutable($value), $locale, $reader),
            \is_string($value) && $isRole && null !== SeededRole::tryFrom($value) => $this->role($value, $locale),
            \is_string($value) && Iter\contains(self::DAY_FIELDS, $field) && Regex\matches($value, self::DAY) => $this->day($value, $locale, 'yMMMd'),
            'plan' === $field && \is_string($value) && null !== ($plan = Plan::tryFrom($value)) => $plan->label($this->translator, $locale),
            \is_string($value) => $coded ? $this->code($value, $locale, self::OWN_WORDS[$action][$value] ?? $value) : $value,
            \is_array($value) && Iter\all($value, static fn (mixed $one): bool => \is_string($one)) => Str\join(Type\vec(Type\string())->coerce($value), ', '),
            default => Json\encode($value),
        };
    }

    private function role(?string $seededAs, string $locale): string
    {
        $seeded = null === $seededAs ? null : SeededRole::tryFrom($seededAs);

        return null === $seeded
            ? $this->translator->trans('audit.value.none', [], 'messages', $locale)
            : $this->seededRoleLabels->label($seeded, $locale);
    }

    /** A stored code in words: "can_edit" reads "Can edit", from audit.value.* where it has a word of its own. */
    private function code(string $code, string $locale, string $word): string
    {
        $key = 'audit.value.' . $word;
        $named = $this->translator->trans($key, [], 'messages', $locale);

        return $named !== $key ? $named : Str\capitalize(Str\replace($code, '_', ' '));
    }

    /** On screen in the reader's zone, as the entry's own time is; in the export in UTC, as its occurred_at is. */
    private function instant(DateTimeImmutable $at, string $locale, ?User $reader): string
    {
        return null === $reader
            ? $at->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z')
            : $this->userMailer->stamp($at, $reader, $locale);
    }

    /** @return array{emails: array<string, ?string>, live: array<string, true>, guests: array<string, ?string>, dishes: array<string, ?string>, organisations: array<string, string>, roles: array<string, string>} */
    private function context(AuditEntry ...$entries): array
    {
        $actors = Vec\unique(Vec\filter_nulls(Vec\map($entries, static fn (AuditEntry $entry): ?string => Actor::User === $entry->getActorType() ? $entry->getActorId()?->toRfc4122() : null)));
        $events = Vec\unique(Vec\filter_nulls(Vec\map($entries, static fn (AuditEntry $entry): ?string => $entry->getEventId()?->toRfc4122())));

        $emails = [] === $actors ? [] : Dict\pull(
            Type\vec(Type\shape(['id' => Type\string(), 'address' => Type\nullable(Type\string())]))->coerce($this->connection->fetchAllAssociative(<<<'SQL'
                SELECT u.id::text AS id, e.address
                FROM   users u
                LEFT JOIN email_addresses e ON e.user_id = u.id AND e.is_primary
                WHERE  u.id::text IN (:ids)
                  AND  u.deleted_at IS NULL
                SQL, ['ids' => $actors], ['ids' => ArrayParameterType::STRING])),
            static fn (array $row): ?string => $row['address'],
            static fn (array $row): string => $row['id'],
        );

        $live = [] === $events ? [] : Dict\from_keys(
            Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(<<<'SQL'
                SELECT id::text
                FROM   events
                WHERE  id::text IN (:ids)
                  AND  deleted_at IS NULL
                SQL, ['ids' => $events], ['ids' => ArrayParameterType::STRING])),
            static fn (): bool => true,
        );

        $roleIds = Vec\unique(Type\vec(Type\string())->coerce(Vec\filter(
            Vec\flat_map($entries, static fn (AuditEntry $entry): array => Vec\flat_map(Vec\values($entry->getChanges()), static fn (array $pair): array => Vec\values($pair))),
            static fn (mixed $value): bool => \is_string($value) && Regex\matches($value, self::UUID),
        )));

        $organisations = Vec\unique(Vec\filter_nulls(Vec\map($entries, static fn (AuditEntry $entry): ?string => $entry->getOrganisationId()?->toRfc4122())));

        $names = [] === $organisations ? [] : Dict\pull(
            Type\vec(Type\shape(['id' => Type\string(), 'name' => Type\string()]))->coerce($this->connection->fetchAllAssociative(<<<'SQL'
                SELECT id::text AS id, name
                FROM   organisations
                WHERE  id::text IN (:ids)
                SQL, ['ids' => $organisations], ['ids' => ArrayParameterType::STRING])),
            static fn (array $row): string => $row['name'],
            static fn (array $row): string => $row['id'],
        );

        $roles = [] === $roleIds || [] === $organisations ? [] : Dict\pull(
            Type\vec(Type\shape(['id' => Type\string(), 'seeded_as' => Type\string()]))->coerce($this->connection->fetchAllAssociative(<<<'SQL'
                SELECT id::text AS id, seeded_as
                FROM   roles
                WHERE  id::text IN (:ids)
                  AND  organisation_id::text IN (:organisations)
                SQL, ['ids' => $roleIds, 'organisations' => $organisations], ['ids' => ArrayParameterType::STRING, 'organisations' => ArrayParameterType::STRING])),
            static fn (array $row): string => $row['seeded_as'],
            static fn (array $row): string => $row['id'],
        );

        return [
            'emails' => $emails,
            'live' => Type\dict(Type\string(), Type\literal_scalar(true))->coerce($live),
            'guests' => $this->stillThere('SELECT g.id::text AS id, g.full_name AS name FROM guests g JOIN events e ON e.id = g.event_id WHERE g.id::text IN (:ids) AND g.removed_at IS NULL AND e.deleted_at IS NULL', self::GUEST, ...$entries),
            'dishes' => $this->stillThere('SELECT id::text AS id, name FROM dishes WHERE id::text IN (:ids)', self::DISH, ...$entries),
            'organisations' => $names,
            'roles' => $roles,
        ];
    }

    /**
     * @param non-empty-string $sql the id and name of each among :ids still there
     *
     * @return array<string, ?string>
     */
    private function stillThere(string $sql, string $subjectType, AuditEntry ...$entries): array
    {
        $ids = Vec\unique(Vec\filter_nulls(Vec\map($entries, static fn (AuditEntry $entry): ?string => $subjectType === $entry->getSubjectType() ? $entry->getSubjectId()->toRfc4122() : null)));

        return [] === $ids ? [] : Dict\pull(
            Type\vec(Type\shape(['id' => Type\string(), 'name' => Type\nullable(Type\string())]))->coerce($this->connection->fetchAllAssociative($sql, ['ids' => $ids], ['ids' => ArrayParameterType::STRING])),
            static fn (array $row): ?string => $row['name'],
            static fn (array $row): string => $row['id'],
        );
    }
}
