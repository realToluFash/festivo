<?php

declare(strict_types=1);

namespace App\Domain\User\AccountDeletion;

use App\AI\InteractionEraser;
use App\Deletion\DeletionRecorder;
use App\Domain\Messaging\AccountMail\AccountMailEraser;
use App\Domain\Messaging\MemberNotices\MemberNoticeEraser;
use App\Domain\Organisation\Invitations\InvitationMailEraser;
use App\Domain\RunOfShow\Cue\Texts\CueRecipientEraser;
use App\Domain\Service\ServiceTaps;
use App\Domain\User\Mail\UserMailer;
use App\Domain\User\Model\DeletionNotice;
use App\Domain\User\VerifiedContacts;
use App\Entity\AccountDeletion;
use App\Entity\User;
use App\Enum\AppleRevocation;
use App\Enum\InvitationStatus;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use App\Enum\RecordedDeletionKind;
use App\Repository\AccountDeletionRepository;
use App\Storage\ObjectStore;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\LockMode;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Log\LoggerInterface;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\Uid\NilUuid;
use Symfony\Component\Uid\Uuid;
use Throwable;

/** The account itself, gone for good. What it did for an organisation stays there as a former member's; docs/architecture/account-deletion.md lists what is kept and why. */
final readonly class AccountRemover
{
    private const array NAMED = [
        ['budget_share_links', 'created_by_id', 'created_by_name'],
        ['conversation_dones', 'done_by_id', 'done_by_name'],
        ['conversation_senders', 'matched_by_id', 'matched_by_name'],
        ['event_changes', 'actor_id', 'actor_name'],
        ['guest_message_tolds', 'marked_by_id', 'marked_by_name'],
        ['guest_messages', 'created_by_id', 'created_by_name'],
        ['guest_messages', 'changed_by_id', 'changed_by_name'],
        ['guest_messages', 'cancelled_by_id', 'cancelled_by_name'],
        ['guests', 'replies_reopened_by_id', 'replies_reopened_by'],
        ['guests', 'reply_recorded_by_id', 'reply_recorded_by'],
        ['guests', 'page_writing_stopped_by_id', 'page_writing_stopped_by'],
        ['kitchen_copies', 'recorded_by_id', 'recorded_by_name'],
        ['meal_answers', 'chosen_by_id', 'chosen_by_name'],
        ['seat_proposals', 'proposed_by_id', 'proposed_by_name'],
    ];

    private const array INSIDE = [
        ['service_trays', 'steps'],
        ['service_steps', 'before'],
        ['service_steps', 'made'],
        ['service_queues', 'places'],
        ['service_plates', 'steps'],
        ['service_plates', 'marks'],
        ['service_plates', 'sent_back'],
        ['service_plates', 'changes'],
        ['service_items', 'run_outs'],
        ['service_items', 'standing'],
        ['service_taps', 'answer'],
        ['service_taps', 'refused'],
        ['owner_claims', 'told'],
        ['credits_warnings', 'sends'],
        ['audit_exports', 'filters'],
        ['scheduled_notifications', 'audience'],
        ['scheduled_notifications', 'payload'],
    ];

    private const array UNLINKED = [['events', 'deleted_by'], ['organisations', 'deleted_by'], ['billing_account_moves', 'chosen_by']];

    private const array FILES = [
        ['organisation_exports', 'archive_key'],
        ['audit_exports', 'file_key'],
        ['guest_data_exports', 'archive_key'],
    ];

    public function __construct(
        private AccountDeletionRepository $accountDeletionRepository,
        private AppleRevoker $appleRevoker,
        private DeletionContact $deletionContact,
        private DeletionNoticeSender $deletionNoticeSender,
        private DeletionRecorder $deletionRecorder,
        private InteractionEraser $interactionEraser,
        private InvitationMailEraser $invitationMailEraser,
        private MemberNoticeEraser $memberNoticeEraser,
        private AccountMailEraser $accountMailEraser,
        private ServiceTaps $serviceTaps,
        private CueRecipientEraser $cueRecipientEraser,
        private UserMailer $userMailer,
        private ObjectStore $objectStore,
        private EntityManagerInterface $entityManager,
        private ManagerRegistry $managerRegistry,
        private Connection $connection,
        private LoggerInterface $logger,
        private ClockInterface $clock,
    ) {
    }

    public function removeDue(): int
    {
        $removed = 0;

        foreach ($this->accountDeletionRepository->findAllIds() as $id) {
            try {
                $removed += $this->remove($id) ? 1 : 0;
            } catch (Throwable $e) {
                $this->logger->error('An account could not be removed; the next run tries again.', ['deletion' => $id->toRfc4122(), 'exception' => $e::class]);
            } finally {
                // A transaction that failed closed the manager, and every one after it would be refused.
                $this->entityManager->isOpen() ? $this->entityManager->clear() : $this->managerRegistry->resetManager();
            }
        }

        return $removed;
    }

    private function remove(Uuid $id): bool
    {
        // The token is needed to revoke it, so while Apple may still answer the account waits.
        if (AppleRevocation::Waiting === $this->appleRevoker->revoke($id)) {
            return false;
        }

        $notice = $this->entityManager->wrapInTransaction(function () use ($id): DeletionNotice|bool {
            $deletion = $this->entityManager->find(AccountDeletion::class, $id, LockMode::PESSIMISTIC_WRITE);

            if (null === $deletion) {
                return false;
            }

            $user = $deletion->getUser();
            $notice = $this->noticeFor($user, $deletion);
            $now = $this->clock->now();
            $this->erase($user);
            $this->deletionRecorder->deleted(RecordedDeletionKind::Account, [$user->getId()], $now, $user->getId());
            $this->entityManager->flush();

            return $notice ?? true;
        });

        if ($notice instanceof DeletionNotice) {
            $this->deletionNoticeSender->send($notice);
        }

        return false !== $notice;
    }

    public function erase(User $user): void
    {
        $id = $user->getId()->toRfc4122();
        $emails = VerifiedContacts::emailsOf($user);
        $numbers = VerifiedContacts::numbersOf($user);
        $this->removeFiles($id);
        $this->removeInvitations($id, $emails);
        // Before the mail: a cue text's delivery still has the credits set aside for it.
        $this->cueRecipientEraser->forget($numbers);
        $this->removeMail($id, $emails, $numbers);
        $this->interactionEraser->eraseForAccount($user->getId());
        $this->memberNoticeEraser->forget($user->getId());
        $this->accountMailEraser->forget($user->getId());
        $this->serviceTaps->forget($user, $this->accountDeletionRepository->findOneFor($user)?->getRoster() ?? []);

        foreach (self::NAMED as [$table, $by, $name]) {
            $this->connection->executeStatement(Str\format('UPDATE %1$s SET %3$s = \'\', %2$s = NULL WHERE %2$s = :user', $table, $by, $name), ['user' => $id]);
        }

        foreach (self::INSIDE as [$table, $column]) {
            $this->connection->executeStatement(
                Str\format('UPDATE %1$s SET %2$s = REPLACE(%2$s::text, :user, :nobody)::%3$s WHERE %2$s::text LIKE :holding', $table, $column, $this->typeOf($table, $column)),
                ['user' => $id, 'nobody' => new NilUuid()->toRfc4122(), 'holding' => '%' . $id . '%'],
            );
        }

        foreach (self::UNLINKED as [$table, $column]) {
            $this->connection->executeStatement(Str\format('UPDATE %1$s SET %2$s = NULL WHERE %2$s = :user', $table, $column), ['user' => $id]);
        }

        $this->connection->executeStatement('UPDATE organisation_sso_providers SET tested_email = NULL, tested_name = NULL WHERE tested_by_id = :user', ['user' => $id]);
        $this->connection->executeStatement('DELETE FROM phone_sign_ins WHERE number IN (:numbers)', ['numbers' => $numbers], ['numbers' => ArrayParameterType::STRING]);
        $this->connection->executeStatement('DELETE FROM pending_registrations WHERE email IN (:emails)', ['emails' => $emails], ['emails' => ArrayParameterType::STRING]);
        // First: a replay closed the account in this same transaction, and on a restored database the users cascade would reach the memberships too late for what closing wrote.
        $this->connection->executeStatement('DELETE FROM memberships WHERE user_id = :user', ['user' => $id]);
        $this->connection->executeStatement('DELETE FROM users WHERE id = :user', ['user' => $id]);
    }

    private function noticeFor(User $user, AccountDeletion $deletion): ?DeletionNotice
    {
        $contact = $this->deletionContact->of($user);

        if (null === $contact || !$this->deletionContact->canTell($contact)) {
            return null;
        }

        $locale = $this->userMailer->localeFor($user);

        return new DeletionNotice(
            $contact['channel'],
            $contact['address'],
            $locale,
            DeletionDay::written(ClosingAccounts::inTheirZone($user, $this->clock->now()), $locale, NotificationChannel::Sms === $contact['channel']),
            AppleRevocation::ByHand === $deletion->getApple(),
        );
    }

    private function removeFiles(string $id): void
    {
        foreach (self::FILES as [$table, $column]) {
            $keys = Type\vec(Type\non_empty_string())->coerce($this->connection->fetchFirstColumn(
                Str\format('SELECT %2$s FROM %1$s WHERE asked_by_id = :user AND %2$s IS NOT NULL', $table, $column),
                ['user' => $id],
            ));

            foreach ($keys as $key) {
                $this->objectStore->discardKept($key);
            }
        }

        $this->connection->executeStatement(
            'UPDATE guest_data_exports SET archive_key = NULL, ended_at = COALESCE(ended_at, :now), asked_by_id = NULL WHERE asked_by_id = :user',
            ['user' => $id, 'now' => $this->clock->now()],
            ['now' => Types::DATETIME_IMMUTABLE],
        );
    }

    /** @param list<string> $emails */
    private function removeInvitations(string $id, array $emails): void
    {
        // One still open is the organisation's to withdraw, so it stays (sc-207053, sc-206888).
        $this->connection->executeStatement(
            'DELETE FROM invitations WHERE accepted_by_id = :user OR (LOWER(email) IN (:emails) AND (status IN (:ended) OR expires_at <= :now))',
            [
                'user' => $id,
                'emails' => $emails,
                'ended' => [InvitationStatus::Accepted->value, InvitationStatus::Declined->value, InvitationStatus::Revoked->value, InvitationStatus::Expired->value],
                'now' => $this->clock->now(),
            ],
            ['emails' => ArrayParameterType::STRING, 'ended' => ArrayParameterType::STRING, 'now' => Types::DATETIME_IMMUTABLE],
        );
        $this->invitationMailEraser->eraseOrphaned();
    }

    /**
     * @param list<string> $emails
     * @param list<string> $numbers
     */
    private function removeMail(string $id, array $emails, array $numbers): void
    {
        $recipients = [$id, ...Vec\map($emails, static fn (string $email): string => UserMailer::person($email)->toRfc4122())];
        $this->connection->executeStatement(
            "DELETE FROM scheduled_notifications WHERE audience->>'kind' IN (:kinds) AND jsonb_array_length((audience->'only')::jsonb) = 1 AND audience->'only'->>0 IN (:recipients)",
            ['kinds' => [NotificationAudienceKind::Member->value, NotificationAudienceKind::Person->value], 'recipients' => $recipients],
            ['kinds' => ArrayParameterType::STRING, 'recipients' => ArrayParameterType::STRING],
        );
        $this->connection->executeStatement(
            'DELETE FROM notification_deliveries WHERE recipient_kind <> :guest AND (recipient_id IN (:recipients) OR address IN (:addresses))',
            ['guest' => NotificationAudienceKind::Guest->value, 'recipients' => $recipients, 'addresses' => [...$emails, ...$numbers]],
            ['recipients' => ArrayParameterType::STRING, 'addresses' => ArrayParameterType::STRING],
        );
    }

    private function typeOf(string $table, string $column): string
    {
        return Type\union(Type\literal_scalar('json'), Type\literal_scalar('jsonb'))->coerce($this->connection->fetchOne(
            'SELECT data_type FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = :table AND column_name = :column',
            ['table' => $table, 'column' => $column],
        ));
    }
}
