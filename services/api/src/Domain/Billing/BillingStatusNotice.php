<?php

declare(strict_types=1);

namespace App\Domain\Billing;

use App\Domain\Messaging\Interfaces\ForgetsRecipientsInterface;
use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\NotificationEventRule;
use App\Enum\NotificationPriority;
use App\Enum\Permission;
use App\Enum\SubscriptionStatus;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Locale\SupportedLocales;
use Closure;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use IntlDateFormatter;
use IntlDatePatternGenerator;
use Psl\Dict;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\DependencyInjection\Attribute\AutowireServiceClosure;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** The email each change in what an organisation can do brings to everyone who reads its billing: past due, read-only and paid (sc-3937). Its body is the banner's words. */
final readonly class BillingStatusNotice implements NotificationTypeInterface, ForgetsRecipientsInterface
{
    public const string NAME = 'billing.status';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private TranslatorInterface $translator,
        /** @var Closure(): MembershipDirectoryInterface resolved at render, so the registry builds without the access layer */
        #[AutowireServiceClosure(MembershipDirectoryInterface::class)]
        private Closure $membershipDirectory,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
    }

    /** @return array<string, mixed> `$status` is past due, read-only, or active for paid */
    public static function payload(Uuid $organisationId, SubscriptionStatus $status, ?DateTimeImmutable $retryAt, ?DateTimeImmutable $readOnlyAt): array
    {
        return [
            'organisationId' => $organisationId->toRfc4122(),
            'status' => $status->value,
            'retryAt' => $retryAt?->format(\DATE_ATOM),
            'readOnlyAt' => $readOnlyAt?->format(\DATE_ATOM),
        ];
    }

    public function name(): string
    {
        return self::NAME;
    }

    public function audienceKind(): NotificationAudienceKind
    {
        return NotificationAudienceKind::Member;
    }

    public function category(): NotificationCategory
    {
        return NotificationCategory::Money;
    }

    public function priority(): NotificationPriority
    {
        return NotificationPriority::Normal;
    }

    public function channels(): array
    {
        return [NotificationChannel::Email];
    }

    public function eventRule(): NotificationEventRule
    {
        return NotificationEventRule::Automatic;
    }

    public function canBeSwitchedOff(): bool
    {
        return false;
    }

    public function tooLateAt(DateTimeImmutable $dueAt, ?EventTimes $event): ?DateTimeImmutable
    {
        return null;
    }

    public function carriesCode(): bool
    {
        return false;
    }

    public function supersedesEarlier(): bool
    {
        return false;
    }

    public function reachesSuppressed(): bool
    {
        return false;
    }

    public function isGuestMessage(): bool
    {
        return false;
    }

    public function collapseKey(array $payload): ?string
    {
        return null;
    }

    public function isStillDue(array $payload, ?Uuid $recipient = null): bool
    {
        return null !== $this->organisation(self::shape($payload)['organisationId']);
    }

    public function thread(array $payload): ?string
    {
        return null;
    }

    public function render(NotificationChannel $channel, Recipient $recipient, array $payloads): RenderedNotification
    {
        $notice = self::shape($payloads[0]);
        $locale = $recipient->locale;
        $organisation = $this->organisation($notice['organisationId']);
        $name = $organisation?->getName() ?? '';
        $zone = $organisation?->getTimezone() ?? 'UTC';
        $status = SubscriptionStatus::from($notice['status']);

        [$subject, $lines] = match ($status) {
            SubscriptionStatus::PastDue => ['billing_status.past_due.subject', Vec\filter_nulls([
                $this->trans('billing_status.failed', [], $locale),
                null === $notice['retryAt'] ? null : $this->trans('billing_status.retry', ['retryDate' => self::day($notice['retryAt'], $zone, $locale)], $locale),
                null === $notice['readOnlyAt'] ? null : $this->trans('billing_status.read_only_from', ['readOnlyDate' => self::day($notice['readOnlyAt'], $zone, $locale), 'organisation' => $name], $locale),
            ])],
            SubscriptionStatus::ReadOnly => ['billing_status.read_only.subject', [$this->trans('billing_status.read_only', [], $locale)]],
            default => ['billing_status.paid.subject', [$this->trans('billing_status.paid', [], $locale)]],
        };

        $title = $this->trans($subject, ['organisation' => $name], $locale);
        $body = [$title, '', Str\join($lines, ' ')];

        if (SubscriptionStatus::Active !== $status && $this->manages($recipient->id, $notice['organisationId'])) {
            $place = '/app/settings/plan-and-billing?organisation=' . $notice['organisationId'] . '#payment-method';
            $body[] = '';
            $body[] = $this->trans('payment_reminder.email.link', ['label' => $this->trans('billing_status.update_payment_method', [], $locale), 'url' => Str\trim_right($this->webOrigin, '/') . $place], $locale);
        }

        return new RenderedNotification($title, Str\join($body, "\n"));
    }

    private function manages(Uuid $userId, string $organisationId): bool
    {
        $user = $this->entityManager->find(User::class, $userId);

        return null !== $user && true === ($this->membershipDirectory)()->grantsIn($user, Uuid::fromString($organisationId))?->holds(Permission::BillingManage);
    }

    private static function day(string $at, string $timezone, string $locale): string
    {
        $moment = new DateTimeImmutable($at);
        $dates = SupportedLocales::dates($locale);
        $pattern = new IntlDatePatternGenerator($dates)->getBestPattern('EEEEMMMd');
        $formatter = IntlDateFormatter::create($dates, IntlDateFormatter::NONE, IntlDateFormatter::NONE, $timezone, null, false === $pattern ? 'EEEE, MMM d' : $pattern);

        return $formatter?->format($moment) ?: $moment->format('Y-m-d');
    }

    private function organisation(string $id): ?Organisation
    {
        return Uuid::isValid($id) ? $this->entityManager->find(Organisation::class, Uuid::fromString($id)) : null;
    }

    /** @param array<string, mixed> $parameters */
    private function trans(string $key, array $parameters, string $locale): string
    {
        return $this->translator->trans($key, $parameters, 'messages', $locale);
    }

    /**
     * @param array<string, mixed> $payload
     *
     * @return array{organisationId: string, status: string, retryAt: ?string, readOnlyAt: ?string}
     */
    private static function shape(array $payload): array
    {
        return Type\shape([
            'organisationId' => Type\string(),
            'status' => Type\string(),
            'retryAt' => Type\nullable(Type\string()),
            'readOnlyAt' => Type\nullable(Type\string()),
        ])->coerce(Dict\select_keys($payload, ['organisationId', 'status', 'retryAt', 'readOnlyAt']));
    }
}
