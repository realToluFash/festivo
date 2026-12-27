<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Consultation;

use App\Domain\Messaging\Interfaces\NamesPeopleInterface;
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
use App\Locale\FormerMember;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

/** Tells whoever leads a consultation that someone gave it to them, moved it or cancelled it (sc-31228). The times are read when it goes, in their zone. */
final readonly class ConsultationNotice implements NotificationTypeInterface, NamesPeopleInterface
{
    public const string NAME = 'enquiries.consultation_notice';

    public const string GIVEN = 'given';
    public const string MOVED = 'moved';
    public const string CANCELLED = 'cancelled';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private ConsultationWording $consultationWording,
        private FormerMember $formerMember,
    ) {
    }

    /** @return array<string, mixed> */
    public static function payload(Consultation $consultation, string $kind, User $by, User $leader): array
    {
        return [
            'kind' => $kind,
            'consultationId' => $consultation->getId()->toRfc4122(),
            'leaderId' => $leader->getId()->toRfc4122(),
            'by' => $by->getName(),
            'byId' => $by->getId()->toRfc4122(),
        ];
    }

    public function name(): string
    {
        return self::NAME;
    }

    public function nameKeys(): array
    {
        return ['by' => 'byId', 'byId' => null];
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

    public function tooLateAt(DateTimeImmutable $dueAt, ?EventTimes $event): ?DateTimeImmutable
    {
        return null;
    }

    /** Given or moved, while it is still theirs and still on; a cancellation always goes, unless its enquiry has been deleted since. */
    public function isStillDue(array $payload, ?Uuid $recipient = null): bool
    {
        $notice = self::shape($payload);
        $consultation = $this->entityManager->find(Consultation::class, $notice['consultationId']);

        if (null === $consultation || !$consultation->hasEnquiry()) {
            return false;
        }

        if (self::CANCELLED === $notice['kind']) {
            return true;
        }

        return !$consultation->isCancelled() && $consultation->getLedBy()?->getUser()->getId()->toRfc4122() === $notice['leaderId'];
    }

    public function render(NotificationChannel $channel, Recipient $recipient, array $payloads): RenderedNotification
    {
        $notice = self::shape($payloads[0]);
        $consultation = $this->entityManager->find(Consultation::class, $notice['consultationId']) ?? throw new LogicException('Its consultation went after it was found still due.');
        $reader = $this->entityManager->find(User::class, $recipient->id);
        $locale = $recipient->locale;
        $title = $this->consultationWording->trans('consultation_notice.' . $notice['kind'], [
            'person' => $this->formerMember->named($notice['by'], $locale) ?? '',
            'client' => $consultation->getEnquiry()->getClientName(),
            'when' => $this->consultationWording->dayAndTime($consultation, $reader, $locale),
        ], $locale);
        $lines = self::CANCELLED === $notice['kind'] ? [] : $this->consultationWording->placeLines($consultation);
        $tells = self::GIVEN !== $notice['kind'];

        if (NotificationChannel::Email === $channel) {
            return new RenderedNotification($title, $this->consultationWording->email($title, $lines, $consultation, $locale, $tells));
        }

        return new RenderedNotification($title, $lines[0] ?? '', $lines, ConsultationWording::path($consultation, $tells));
    }

    /**
     * @param array<string, mixed> $payload
     *
     * @return array{kind: string, consultationId: string, leaderId: string, by: string}
     */
    private static function shape(array $payload): array
    {
        return Type\shape([
            'kind' => Type\string(),
            'consultationId' => Type\string(),
            'leaderId' => Type\string(),
            'by' => Type\string(),
        ])->coerce($payload);
    }
}
