<?php

declare(strict_types=1);

namespace App\Domain\Billing\Account;

use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\User\Model\AccountDeletionAccepted;
use App\Entity\BillingAccount;
use App\Entity\User;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Http\AfterResponse;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Log\LoggerInterface;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Throwable;

/** An organisation's contact who deletes their account hands it to an owner who stays, here and at the payment provider; with no owner left nobody is written to (sc-206806). */
final readonly class ContactHandover
{
    public function __construct(
        private Connection $connection,
        private EntityManagerInterface $entityManager,
        private ManagerRegistry $managerRegistry,
        private PaymentProviderInterface $paymentProvider,
        private AfterResponse $afterResponse,
        private LoggerInterface $logger,
    ) {
    }

    #[AsEventListener]
    public function accepted(AccountDeletionAccepted $accepted): void
    {
        // The memberships it ended, which the queries below read.
        $this->entityManager->flush();
        $user = $accepted->user;
        $emails = $accepted->emails;

        if ([] === $emails) {
            return;
        }

        foreach ($this->rows('SELECT id, id AS organisation FROM organisations WHERE LOWER(contact_address) IN (:emails)', $emails) as $row) {
            $this->connection->executeStatement('UPDATE organisations SET contact_address = :to WHERE id = :id', ['to' => $this->ownerLeft($row['organisation'], $user) ?? '', 'id' => $row['id']]);
        }

        $this->replaceBillingAccounts($emails, $user);
        $this->replaceContracts($emails, $user);
    }

    /** @return int how many the provider now has right; one it refuses stays owed */
    public function send(): int
    {
        $sent = 0;

        foreach ($this->owed() as $id) {
            try {
                $account = $this->entityManager->find(BillingAccount::class, $id);

                if (null === $account) {
                    continue;
                }

                // accepted() changed it in SQL, behind an account this request may have loaded.
                $this->entityManager->refresh($account);
                $this->paymentProvider->updateContact($account);
                $account->setContactOwed(false);
                $this->entityManager->flush();
                ++$sent;
            } catch (Throwable $refused) {
                $this->logger->error('A billing contact could not be changed at the payment provider; it is tried again.', ['billingAccount' => $id, 'reason' => $refused->getMessage()]);
                // A transaction that failed closed the manager, and every one after it would be refused.
                $this->entityManager->isOpen() ? $this->entityManager->clear() : $this->managerRegistry->resetManager();
            }
        }

        return $sent;
    }

    /** @return list<string> */
    private function owed(): array
    {
        return Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn('SELECT id FROM billing_accounts WHERE contact_owed ORDER BY id'));
    }

    /** @param non-empty-list<string> $emails */
    private function replaceBillingAccounts(array $emails, User $user): void
    {
        $rows = $this->rows('SELECT b.id, s.organisation_id AS organisation FROM billing_accounts b LEFT JOIN subscriptions s ON s.billing_account_id = b.id WHERE LOWER(b.contact_email) IN (:emails) ORDER BY s.created_at, s.id', $emails);

        foreach (Vec\unique(Vec\map($rows, static fn (array $row): string => $row['id'])) as $id) {
            $owners = Vec\filter_nulls(Vec\map(
                Vec\filter($rows, static fn (array $row): bool => $id === $row['id']),
                fn (array $row): ?string => $this->ownerLeft($row['organisation'], $user),
            ));
            $this->connection->executeStatement(
                'UPDATE billing_accounts SET contact_email = :to, contact_owed = provider_customer_ref IS NOT NULL WHERE id = :id',
                ['to' => Iter\first($owners) ?? '', 'id' => $id],
            );
        }

        if ([] !== $rows) {
            $this->afterResponse->defer($this->send(...));
        }
    }

    /** @param non-empty-list<string> $emails */
    private function replaceContracts(array $emails, User $user): void
    {
        $rows = $this->rows('SELECT c.id, c.organisation_id AS organisation FROM contracts c WHERE EXISTS (SELECT 1 FROM json_array_elements_text(c.billing_contacts::json) AS contact WHERE LOWER(contact) IN (:emails))', $emails);

        foreach ($rows as $row) {
            $contacts = Type\vec(Type\string())->coerce(Json\decode(Type\string()->coerce($this->connection->fetchOne('SELECT billing_contacts FROM contracts WHERE id = :id', ['id' => $row['id']]))));
            $owner = $this->ownerLeft($row['organisation'], $user);
            $kept = Vec\filter_nulls(Vec\map($contacts, static fn (string $contact): ?string => Iter\contains($emails, Str\lowercase($contact)) ? $owner : $contact));
            $this->connection->executeStatement('UPDATE contracts SET billing_contacts = :contacts WHERE id = :id', ['contacts' => Json\encode(Vec\values(Vec\unique($kept))), 'id' => $row['id']]);
        }
    }

    /**
     * @param non-empty-list<string> $emails
     *
     * @return list<array{id: string, organisation: ?string}>
     */
    private function rows(string $sql, array $emails): array
    {
        return Type\vec(Type\shape(['id' => Type\string(), 'organisation' => Type\nullable(Type\string())]))->coerce(
            $this->connection->fetchAllAssociative($sql, ['emails' => $emails], ['emails' => ArrayParameterType::STRING]),
        );
    }

    /** The verified address of the owner there longest who stays. */
    private function ownerLeft(?string $organisation, User $leaving): ?string
    {
        $address = null === $organisation ? false : $this->connection->fetchOne(
            <<<'SQL'
                SELECT e.address
                FROM   memberships m
                JOIN   roles r ON r.id = m.role_id AND r.seeded_as = :owner
                JOIN   users u ON u.id = m.user_id AND u.deletion_accepted_at IS NULL
                JOIN   email_addresses e ON e.user_id = u.id AND e.is_primary AND e.verified_at IS NOT NULL
                WHERE  m.organisation_id = :organisation AND m.status = :active AND m.user_id <> :leaving
                ORDER  BY m.joined_at, m.id
                LIMIT  1
                SQL,
            ['owner' => SeededRole::Owner->value, 'active' => MembershipStatus::Active->value, 'organisation' => $organisation, 'leaving' => $leaving->getId()->toRfc4122()],
        );

        return \is_string($address) ? $address : null;
    }
}
