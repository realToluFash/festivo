<?php

declare(strict_types=1);

namespace App\Domain\Billing\Support;

use App\Audit\Auditor;
use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\Model\PlanTerms;
use App\Domain\Billing\Entitlements;
use App\Domain\Billing\Support\Mail\SupportOverrideNotice;
use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\Trigger;
use App\Domain\Messaging\NotificationScheduler;
use App\Domain\Organisation\Plan\EnterpriseSettings;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\SupportOverride;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\CatalogueLimit;
use App\Enum\ErrorCode;
use App\Enum\PlanFeature;
use App\Http\Exception\ApiException;
use App\Locale\LocaleNumbers;
use App\Locale\SupportedLocales;
use App\Repository\MembershipRepository;
use App\Repository\SubscriptionRepository;
use App\Repository\SupportOverrideRepository;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use IntlDateFormatter;
use IntlDatePatternGenerator;
use Psl\Iter;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** Soirely support lifts one limit or turns on one feature for an organisation, until the end of a day in UTC at most the catalogue's days away, and ends it early (sc-147454). An override only ever gives more than the plan (pm, 11 Dec). */
final readonly class SupportOverrides
{
    public const string ADDED = 'organisation.override_added';

    public const string ENDED = 'organisation.override_ended';

    public const string LAPSED = 'organisation.override_lapsed';

    public const int REMINDER_DAYS = 3;

    public const int REASON_MAXIMUM = 2000;

    /** A text or WhatsApp message is paid for in credits, and credits are a balance granted once a period rather than a cap, so none of the three has anything to lift; giving credits is sc-147455's grant (pm, 13 Dec). */
    private const array NEVER_OFFERED = [CatalogueLimit::Sms, CatalogueLimit::WhatsApp, CatalogueLimit::Credits];

    public function __construct(
        private EntityManagerInterface $entityManager,
        private SubscriptionRepository $subscriptionRepository,
        private SupportOverrideRepository $supportOverrideRepository,
        private MembershipRepository $membershipRepository,
        private Catalogue $catalogue,
        private Entitlements $entitlements,
        private NotificationScheduler $notificationScheduler,
        private Auditor $auditor,
        private ClockInterface $clock,
        private LocaleNumbers $localeNumbers,
        private EnterpriseSettings $enterpriseSettings,
    ) {
    }

    public function planTermsOf(Organisation $organisation): PlanTerms
    {
        $subscription = $this->subscriptionRepository->findCurrentOf($organisation->getId());

        return $this->catalogue->soldTo($subscription)->plan($subscription->getPlan());
    }

    /** @return array{limits: list<CatalogueLimit>, features: list<PlanFeature>} */
    public function offered(Organisation $organisation, PlanTerms $terms): array
    {
        if (null === $terms->supportOverrideDays) {
            return ['limits' => [], 'features' => []];
        }

        return [
            'limits' => Vec\filter(CatalogueLimit::cases(), static fn (CatalogueLimit $limit): bool => !Iter\contains(self::NEVER_OFFERED, $limit) && !$terms->limit($limit)->allowance->isUnlimited()),
            'features' => Vec\filter(PlanFeature::cases(), fn (PlanFeature $feature): bool => !$terms->unlocksSetting($feature) && $this->enterpriseSettings->canBeOverridden($organisation, $feature)),
        ];
    }

    /** @return array{first: DateTimeImmutable, last: DateTimeImmutable} the days, at midnight UTC, an override may end on */
    public function window(PlanTerms $terms): array
    {
        $today = self::today($this->clock->now());

        return [
            'first' => $today->modify('+1 day'),
            'last' => $today->modify(Str\format('+%d days', $terms->supportOverrideDays ?? 0)),
        ];
    }

    public function isActive(SupportOverride $override): bool
    {
        return null === $override->getEndedAt() && $override->getEndsAt() > $this->clock->now();
    }

    /**
     * Numbers follow the language alone, as on the page (sc-39398); days take the device's region too (sc-207581).
     *
     * @param array{limit: ?string, feature: ?string, value: ?string, endsOn: ?string, reason: ?string} $body
     *
     * @throws ApiException
     */
    public function add(Organisation $organisation, User $staff, array $body, string $locale, string $formattingLocale): SupportOverride
    {
        return $this->entityManager->wrapInTransaction(function () use ($organisation, $staff, $body, $locale, $formattingLocale): SupportOverride {
            $this->entityManager->refresh($organisation, LockMode::PESSIMISTIC_WRITE);
            $terms = $this->planTermsOf($organisation);
            $offered = $this->offered($organisation, $terms);
            $window = $this->window($terms);
            $violations = [];

            $limit = CatalogueLimit::tryFrom($body['limit'] ?? '');
            $feature = null === $limit ? PlanFeature::tryFrom($body['feature'] ?? '') : null;

            if (null !== $limit && !Iter\contains($offered['limits'], $limit)) {
                $limit = null;
            }

            if (null !== $feature && !Iter\contains($offered['features'], $feature)) {
                $feature = null;
            }

            if (null === $limit && null === $feature) {
                $violations[] = self::violation('what', 'validation.override_what_blank');
            } elseif ($this->isTaken($organisation, $limit, $feature)) {
                $violations[] = self::violation('what', 'validation.override_taken');
            }

            $value = null;

            if (null !== $limit) {
                $planAmount = $terms->limit($limit)->allowance->amount ?? 0;
                $typed = Str\trim($body['value'] ?? '');
                $value = LocaleNumbers::whole($typed, $locale);

                if ('' === $typed) {
                    $violations[] = self::violation('value', 'validation.override_value_blank');
                } elseif (null === $value) {
                    $violations[] = self::violation('value', 'validation.override_value_whole');
                } elseif ($value <= $planAmount) {
                    $violations[] = self::violation('value', 'validation.override_value_above', ['plan' => CatalogueLimit::StorageBytes === $limit ? $this->localeNumbers->size($planAmount, $locale) : $this->localeNumbers->decimal($planAmount, locale: $locale)]);
                }
            }

            $endsOn = self::day($body['endsOn'] ?? '');

            if (null === $endsOn) {
                $violations[] = self::violation('endsOn', 'validation.override_ends_blank');
            } elseif ($endsOn < $window['first']) {
                $violations[] = self::violation('endsOn', 'validation.override_ends_early', ['first' => self::written($window['first'], $formattingLocale)]);
            } elseif ($endsOn > $window['last']) {
                $violations[] = self::violation('endsOn', 'validation.override_ends_late', ['last' => self::written($window['last'], $formattingLocale), 'days' => $terms->supportOverrideDays ?? 0]);
            }

            $reason = Str\trim($body['reason'] ?? '');

            if ('' === $reason) {
                $violations[] = self::violation('reason', 'validation.override_reason_blank');
            } elseif (Str\length($reason) > self::REASON_MAXIMUM) {
                $violations[] = self::violation('reason', 'validation.override_reason_long', ['count' => self::REASON_MAXIMUM]);
            }

            if ([] !== $violations || null === $endsOn || '' === $reason) {
                throw ApiException::validation($violations);
            }

            $value = null === $limit ? null : Type\int()->coerce($value);
            $now = $this->clock->now();
            $override = new SupportOverride($organisation, $limit, $feature, $value, $endsOn->modify('+1 day'), $staff, $reason, $now);
            $this->entityManager->persist($override);
            $this->auditor->record(self::ADDED, 'Organisation', $organisation->getId(), Actor::Agent, $staff->getId(), $staff->getName(), [
                ...self::changeOf($terms, $override, true),
                'endsOn' => [null, $endsOn->format('Y-m-d')],
                'reason' => [null, $reason],
            ], $now);
            $this->entityManager->flush();
            $this->tell($override, SupportOverrideNotice::STARTED, $now);

            if ($endsOn->modify('+1 day') > $now->modify(Str\format('+%d days', self::REMINDER_DAYS))) {
                $this->tell($override, SupportOverrideNotice::ENDING, $override->getEndsAt()->modify(Str\format('-%d days', self::REMINDER_DAYS)));
            }

            $this->entitlements->forget($organisation->getId());

            return $override;
        });
    }

    /** @throws ApiException */
    public function end(SupportOverride $override, User $staff, string $reason): SupportOverride
    {
        $reason = Str\trim($reason);

        if ('' === $reason) {
            throw ApiException::validation([self::violation('reason', 'validation.override_reason_blank')]);
        }

        if (Str\length($reason) > self::REASON_MAXIMUM) {
            throw ApiException::validation([self::violation('reason', 'validation.override_reason_long', ['count' => self::REASON_MAXIMUM])]);
        }

        return $this->entityManager->wrapInTransaction(function () use ($override, $staff, $reason): SupportOverride {
            $this->entityManager->refresh($override, LockMode::PESSIMISTIC_WRITE);

            if (!$this->isActive($override)) {
                throw new ApiException(ErrorCode::Conflict, 'support.override_ended', members: ['override' => 'ended']);
            }

            $now = $this->clock->now();
            $override->setEndedAt($now);
            $override->setEndedByName($staff->getName());
            $override->setEndReason($reason);
            $organisation = $override->getOrganisation();
            $this->auditor->record(self::ENDED, 'Organisation', $organisation->getId(), Actor::Agent, $staff->getId(), $staff->getName(), [
                ...self::changeOf($this->planTermsOf($organisation), $override, false),
                'reason' => [null, $reason],
            ], $now);
            $this->entityManager->flush();
            $this->notificationScheduler->cancel(self::reminderKey($override));
            $this->tell($override, SupportOverrideNotice::ENDED, $now);
            $this->entitlements->forget($organisation->getId());

            return $override;
        });
    }

    /** @return int how many overrides that reached their date were put in the Audit log, by System at the last second of their day (sc-169216) */
    public function recordLapsed(): int
    {
        return $this->entityManager->wrapInTransaction(function (): int {
            $lapsed = $this->supportOverrideRepository->findLapsedUnrecordedForUpdate($this->clock->now());

            foreach ($lapsed as $override) {
                $organisation = $override->getOrganisation();
                $this->auditor->record(self::LAPSED, 'Organisation', $organisation->getId(), Actor::System, changes: self::changeOf($this->planTermsOf($organisation), $override, false), occurredAt: $override->getEndsAt()->modify('-1 second'));
                $override->markLapseRecorded();
            }

            $this->entityManager->flush();

            return Iter\count($lapsed);
        });
    }

    public static function reminderKey(SupportOverride $override): string
    {
        return Str\format('support_override:%s:%s', $override->getId()->toRfc4122(), SupportOverrideNotice::ENDING);
    }

    private function isTaken(Organisation $organisation, ?CatalogueLimit $limit, ?PlanFeature $feature): bool
    {
        return Iter\any(
            $this->supportOverrideRepository->findActiveOf($organisation->getId(), $this->clock->now()),
            static fn (SupportOverride $active): bool => (null !== $limit && $limit === $active->getLimit()) || (null !== $feature && $feature === $active->getFeature()),
        );
    }

    /** @return array<string, array{0: int|string|bool, 1: int|string|bool}> the one thing it lifts, from the plan's value to the override's, or back */
    private static function changeOf(PlanTerms $terms, SupportOverride $override, bool $added): array
    {
        $limit = $override->getLimit();
        $feature = $override->getFeature();
        [$field, $before, $after] = null !== $limit
            ? ['override.limit.' . $limit->value, $terms->limit($limit)->allowance->written(), $override->getValue() ?? 0]
            : ['override.feature.' . ($feature?->value ?? ''), null !== $feature && $terms->unlocks($feature), true];

        return [$field => $added ? [$before, $after] : [$after, $before]];
    }

    private function tell(SupportOverride $override, string $email, DateTimeImmutable $at): void
    {
        $organisation = $override->getOrganisation();
        $owners = Vec\filter($this->membershipRepository->findOwnersIn($organisation), static fn (Membership $owner): bool => $owner->isActive());

        if ([] === $owners) {
            return;
        }

        $source = SupportOverrideNotice::ENDING === $email ? self::reminderKey($override) : Str\format('support_override:%s:%s', $override->getId()->toRfc4122(), $email);
        $this->notificationScheduler->schedule(
            SupportOverrideNotice::NAME,
            $source,
            $source,
            Trigger::at($at),
            Audience::members($organisation->getId(), Vec\map($owners, static fn (Membership $owner) => $owner->getUser()->getId())),
            SupportOverrideNotice::payload($email, $override),
        );
    }

    private static function today(DateTimeImmutable $now): DateTimeImmutable
    {
        return $now->setTimezone(new DateTimeZone('UTC'))->setTime(0, 0);
    }

    private static function day(string $typed): ?DateTimeImmutable
    {
        $typed = Str\trim($typed);

        if (!Regex\matches($typed, '/^\d{4}-\d{2}-\d{2}$/')) {
            return null;
        }

        $day = DateTimeImmutable::createFromFormat('!Y-m-d', $typed, new DateTimeZone('UTC'));

        return false === $day || $day->format('Y-m-d') !== $typed ? null : $day;
    }

    private static function written(DateTimeImmutable $day, string $locale): string
    {
        $dates = SupportedLocales::dates($locale);
        $pattern = new IntlDatePatternGenerator($dates)->getBestPattern('yMMMd') ?: 'd MMM y';
        $formatter = IntlDateFormatter::create($dates, IntlDateFormatter::NONE, IntlDateFormatter::NONE, 'UTC', null, $pattern);

        return $formatter?->format($day) ?: $day->format('Y-m-d');
    }

    /**
     * @param array<string, int|string> $parameters
     *
     * @return array{propertyPath: string, message: string, code: string, parameters: array<string, int|string>}
     */
    private static function violation(string $path, string $key, array $parameters = []): array
    {
        return [
            'propertyPath' => $path,
            'message' => $key,
            'code' => ErrorCode::ValidationFailed->value,
            'parameters' => $parameters,
        ];
    }
}
