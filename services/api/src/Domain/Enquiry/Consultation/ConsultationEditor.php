<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Consultation;

use App\Audit\Auditor;
use App\Domain\Enquiry\EnquiryRules;
use App\Domain\Enquiry\Model\EnquiryViewer;
use App\Entity\Consultation;
use App\Entity\Enquiry;
use App\Entity\Membership;
use App\Enum\Actor;
use App\Enum\EnquiryStatus;
use App\Enum\MembershipStatus;
use App\Http\Exception\ApiException;
use App\Repository\ConsultationRepository;
use App\Repository\MembershipRepository;
use DateTimeImmutable;
use DateTimeInterface;
use DateTimeZone;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** @phpstan-import-type TypedConsultation from ConsultationRules */
final readonly class ConsultationEditor
{
    public const string BOOKED = 'enquiry.consultation_booked';
    public const string CHANGED = 'enquiry.consultation_changed';
    public const string CANCELLED = 'enquiry.consultation_cancelled';

    public function __construct(
        private ConsultationRules $consultationRules,
        private EnquiryRules $enquiryRules,
        private ConsultationRepository $consultationRepository,
        private MembershipRepository $membershipRepository,
        private ConsultationNotices $consultationNotices,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private ClockInterface $clock,
    ) {
    }

    /** @param TypedConsultation $typed */
    public function book(Enquiry $enquiry, EnquiryViewer $viewer, array $typed, ?string $ledBy, bool $ledBySent): Consultation
    {
        $this->mayEdit($enquiry, $viewer);

        if (EnquiryStatus::Open !== $enquiry->getStatus()) {
            throw ApiException::conflict('enquiries.not_open');
        }

        $now = $this->clock->now();
        $leader = match (true) {
            !$viewer->manages => $viewer->membership,
            $ledBySent => $this->leader($enquiry, $ledBy),
            default => $enquiry->getAssignedTo(),
        };
        $fields = $this->consultationRules->check($typed, true, $now, null === $leader ? ['ledBy' => $this->leaderRefused()] : []);

        if (null === $leader) {
            throw ApiException::validation([$this->leaderRefused()]);
        }

        $consultation = new Consultation($enquiry, $fields->startsAt, $fields->timeZone, $fields->minutes, $fields->how, $leader, $viewer->user, $now);
        $consultation->setHow($fields->how, $fields->where, $fields->link);
        $this->entityManager->persist($consultation);
        $enquiry->setChangedAt($now);
        $this->keepLatest($enquiry, $consultation);

        $this->record(self::BOOKED, $consultation, $viewer, ['startsAt' => [null, self::instant($consultation)], 'ledBy' => [null, $leader->getId()->toRfc4122()]]);
        $this->consultationNotices->given($consultation, $viewer->user);
        $this->consultationNotices->remind($consultation);
        $this->entityManager->flush();

        return $consultation;
    }

    /** @param TypedConsultation $typed */
    public function change(Enquiry $enquiry, Consultation $consultation, EnquiryViewer $viewer, array $typed, ?string $ledBy, bool $ledBySent): void
    {
        $this->mayEdit($enquiry, $viewer);
        $now = $this->clock->now();
        $this->mayChange($consultation, $now);

        $zoneBefore = $consultation->getTimeZone();
        $startBefore = $consultation->getStartsAt();
        $wallBefore = $startBefore->setTimezone(new DateTimeZone($zoneBefore));
        $startChanged = $typed['date'] !== $wallBefore->format('Y-m-d') || $typed['time'] !== $wallBefore->format('H:i') || $typed['timeZone'] !== $zoneBefore;
        $leaderBefore = $consultation->getLedBy();
        $leader = $leaderBefore;

        if ($ledBySent && $viewer->manages) {
            $leader = $this->leader($enquiry, $ledBy);
        } elseif ($ledBySent && ($ledBy ?? '') !== ($leaderBefore?->getId()->toRfc4122() ?? '')) {
            throw ApiException::forbidden('consultations.lead_refused');
        }

        $leaderRefused = $ledBySent && $viewer->manages && null === $leader;
        $fields = $this->consultationRules->check($typed, $startChanged, $now, $leaderRefused ? ['ledBy' => $this->leaderRefused()] : []);

        if ($leaderRefused) {
            throw ApiException::validation([$this->leaderRefused()]);
        }

        $before = self::audited($consultation);
        $placeBefore = [$consultation->getWhere(), $consultation->getLink()];
        $consultation->moveTo($fields->startsAt, $fields->timeZone, $fields->minutes);
        $consultation->setHow($fields->how, $fields->where, $fields->link);
        $consultation->setLedBy($leader);
        $changes = Auditor::diff($before, self::audited($consultation));

        if ([] === $changes && $placeBefore !== [$consultation->getWhere(), $consultation->getLink()]) {
            $changes = ['placeOrLink' => [true, true]];
        }

        if ([] === $changes) {
            return;
        }

        $consultation->changed($now);
        $enquiry->setChangedAt($now);
        $this->keepLatest($enquiry);
        $this->record(self::CHANGED, $consultation, $viewer, $changes);

        $newLeader = !self::same($leaderBefore, $leader);

        if ($newLeader) {
            $this->consultationNotices->given($consultation, $viewer->user);
        } elseif ($startBefore->getTimestamp() !== $fields->startsAt->getTimestamp()) {
            $this->consultationNotices->moved($consultation, $viewer->user);
        }

        $this->consultationNotices->remind($consultation);
        $this->entityManager->flush();
    }

    public function cancel(Enquiry $enquiry, Consultation $consultation, EnquiryViewer $viewer): void
    {
        $this->mayEdit($enquiry, $viewer);
        $now = $this->clock->now();
        $this->mayChange($consultation, $now);

        $this->cancelOne($consultation, $now, Actor::User, $viewer->user->getId(), $viewer->user->getName());
        $enquiry->setChangedAt($now);
        $this->keepLatest($enquiry);
        $this->consultationNotices->cancelled($consultation, $viewer->user);
        $this->entityManager->flush();
    }

    /** @return int how many it cancelled, held ones left as they are; flushing is the caller's */
    public function cancelAhead(Enquiry $enquiry, EnquiryViewer $viewer): int
    {
        $now = $this->clock->now();
        $cancelled = 0;

        foreach ($this->consultationRepository->findOn($enquiry) as $consultation) {
            if (!$consultation->isAhead($now)) {
                continue;
            }

            $this->cancelOne($consultation, $now, Actor::User, $viewer->user->getId(), $viewer->user->getName());
            $this->consultationNotices->cancelled($consultation, $viewer->user);
            ++$cancelled;
        }

        $this->keepLatest($enquiry);

        return $cancelled;
    }

    /** Its enquiry is being deleted (sc-31235): each leaves it and the Calendar, and the feed marks it cancelled. Nobody is told, no reminder fires, and the bells keep nothing about them (sc-152344). Flushing is the caller's. */
    public function deleteWith(Enquiry $enquiry): void
    {
        $now = $this->clock->now();
        $consultations = $this->consultationRepository->findOn($enquiry);

        foreach ($consultations as $consultation) {
            $consultation->leaveDeleted($now);
            $this->consultationNotices->remind($consultation);
        }

        $this->consultationNotices->takeFromBells($consultations);
    }

    /** Whoever leaves the organisation leads nothing: Nobody leading, and no reminder until someone is given it. Flushing is the caller's. */
    public function unlead(Membership $from, Actor $actor, ?Uuid $actorId, ?string $actorLabel): void
    {
        foreach ($this->consultationRepository->findLedBy($from) as $consultation) {
            $consultation->setLedBy(null);
            $this->consultationNotices->remind($consultation);
            $this->auditor->record(self::CHANGED, 'Enquiry', $consultation->getEnquiry()->getId(), $actor, $actorId, $actorLabel, ['consultation' => [null, $consultation->getId()->toRfc4122()], 'ledBy' => [$from->getId()->toRfc4122(), null]]);
        }
    }

    private function cancelOne(Consultation $consultation, DateTimeImmutable $now, Actor $actor, ?Uuid $actorId, ?string $actorLabel): void
    {
        $consultation->cancel($now);
        $this->consultationNotices->remind($consultation);
        $this->auditor->record(self::CANCELLED, 'Enquiry', $consultation->getEnquiry()->getId(), $actor, $actorId, $actorLabel, ['consultation' => [null, $consultation->getId()->toRfc4122()], 'cancelled' => [false, true]]);
    }

    private function mayEdit(Enquiry $enquiry, EnquiryViewer $viewer): void
    {
        if (!$viewer->sees($enquiry)) {
            throw ApiException::forbidden('consultations.edit_refused');
        }

        if (null !== $enquiry->getErasedAt()) {
            throw ApiException::conflict('enquiries.erased');
        }
    }

    /** What keeps the enquiry from erasure as a change does: its latest start not cancelled. `$added` is not yet flushed, so no query finds it. */
    private function keepLatest(Enquiry $enquiry, ?Consultation $added = null): void
    {
        $latest = null;

        foreach ([...$this->consultationRepository->findOn($enquiry), ...(null === $added ? [] : [$added])] as $consultation) {
            if (!$consultation->isCancelled() && (null === $latest || $consultation->getStartsAt() > $latest)) {
                $latest = $consultation->getStartsAt();
            }
        }

        $enquiry->setLastConsultationAt($latest);
    }

    private function mayChange(Consultation $consultation, DateTimeImmutable $now): void
    {
        if ($consultation->isCancelled()) {
            throw ApiException::conflict('consultations.cancelled');
        }

        if ($consultation->isHeld($now)) {
            throw ApiException::conflict('consultations.held');
        }
    }

    /** Null when it is no active member of the organisation, refused with the rest of the form. */
    private function leader(Enquiry $enquiry, ?string $membershipId): ?Membership
    {
        $membership = null !== $membershipId && Uuid::isValid($membershipId) ? $this->membershipRepository->findOneBy(['id' => $membershipId, 'organisation' => $enquiry->getOrganisation()]) : null;

        return null !== $membership && MembershipStatus::Active === $membership->getStatus() ? $membership : null;
    }

    /** @return array{propertyPath: string, message: string, code: string} */
    private function leaderRefused(): array
    {
        return $this->enquiryRules->violation('ledBy', 'validation.consultation_leader_invalid');
    }

    private static function same(?Membership $one, ?Membership $other): bool
    {
        return $one?->getId()->toRfc4122() === $other?->getId()->toRfc4122();
    }

    private static function instant(Consultation $consultation): string
    {
        return $consultation->getStartsAt()->format(DateTimeInterface::ATOM);
    }

    /** @return array<string, mixed> the place and link left out, as the enquiry's own are (sc-31235): one changed for another is recorded as `placeOrLink` [true, true] */
    private static function audited(Consultation $consultation): array
    {
        return [
            'startsAt' => self::instant($consultation),
            'timeZone' => $consultation->getTimeZone(),
            'minutes' => $consultation->getMinutes(),
            'how' => $consultation->getHow()->value,
            'placeOrLink' => null !== $consultation->getWhere() || null !== $consultation->getLink(),
            'ledBy' => $consultation->getLedBy()?->getId()->toRfc4122(),
        ];
    }

    /** @param array<string, array{0: mixed, 1: mixed}> $changes */
    private function record(string $action, Consultation $consultation, EnquiryViewer $viewer, array $changes): void
    {
        $this->auditor->record($action, 'Enquiry', $consultation->getEnquiry()->getId(), Actor::User, $viewer->user->getId(), $viewer->user->getName(), ['consultation' => [null, $consultation->getId()->toRfc4122()], ...$changes]);
    }
}
