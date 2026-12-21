<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Consultation;

use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Entity\Consultation;
use App\Entity\User;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\NotificationEventRule;
use App\Enum\NotificationPriority;
use DateTimeImmutable;
use DateTimeInterface;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

/** An hour before a consultation starts, to whoever leads it (sc-31228). One a person no longer leads, or whose start has moved, is not sent: the move scheduled its own. */
final readonly class ConsultationReminder implements NotificationTypeInterface
{
    public const string NAME = 'enquiries.consultation_reminder';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private ConsultationWording $consultationWording,
    ) {
    }

    public static function key(Consultation $consultation): string
    {
        return self::NAME . ':' . $consultation->getId()->toRfc4122();
    }

    /** @return array<string, mixed> */
    public static function payload(Consultation $consultation, User $leader): array
    {
        return [
            'consultationId' => $consultation->getId()->toRfc4122(),
            'startsAt' => $consultation->getStartsAt()->format(DateTimeInterface::ATOM),
            'leaderId' => $leader->getId()->toRfc4122(),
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
        return NotificationCategory::Enquiries;
    }

    public function priority(): NotificationPriority
    {
        return NotificationPriority::Normal;
    }

    public function channels(): array
    {
        return [NotificationChannel::InApp, NotificationChannel::Push, NotificationChannel::Email];
    }

    public function eventRule(): NotificationEventRule
    {
        return NotificationEventRule::Automatic;
    }

    public function canBeSwitchedOff(): bool
    {
        return true;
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

    public function thread(array $payload): ?string
    {
        return null;
    }

    /** Never once it has started. */
    public function tooLateAt(DateTimeImmutable $dueAt, ?EventTimes $event): ?DateTimeImmutable
    {
        return $dueAt->modify('+60 minutes');
    }

    public function isStillDue(array $payload, ?Uuid $recipient = null): bool
    {
        $reminder = self::shape($payload);
        $consultation = $this->entityManager->find(Consultation::class, $reminder['consultationId']);

        return null !== $consultation
            && !$consultation->isCancelled()
            && $consultation->getStartsAt()->getTimestamp() === new DateTimeImmutable($reminder['startsAt'])->getTimestamp()
            && $consultation->getLedBy()?->getUser()->getId()->toRfc4122() === $reminder['leaderId'];
    }

    public function render(NotificationChannel $channel, Recipient $recipient, array $payloads): RenderedNotification
    {
        $reminder = self::shape($payloads[0]);
        $consultation = $this->entityManager->find(Consultation::class, $reminder['consultationId']) ?? throw new LogicException('Its consultation went after it was found still due.');
        $reader = $this->entityManager->find(User::class, $recipient->id);
        $locale = $recipient->locale;
        $title = $this->consultationWording->trans('consultation_reminder.title', [
            'client' => $consultation->getEnquiry()->getClientName(),
            'time' => $this->consultationWording->time($consultation, $reader, $locale),
        ], $locale);
        $lines = $this->consultationWording->placeLines($consultation);

        if (NotificationChannel::Email === $channel) {
            return new RenderedNotification($title, $this->consultationWording->email($title, $lines, $consultation, $locale));
        }

        return new RenderedNotification($title, $lines[0] ?? '', $lines, ConsultationWording::path($consultation));
    }

    /**
     * @param array<string, mixed> $payload
     *
     * @return array{consultationId: string, startsAt: string, leaderId: string}
     */
    private static function shape(array $payload): array
    {
        return Type\shape([
            'consultationId' => Type\string(),
            'startsAt' => Type\string(),
            'leaderId' => Type\string(),
        ])->coerce($payload);
    }
}
