<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits;

use App\Domain\Messaging\Credits\ReleaseHeldForCredits;
use Doctrine\DBAL\Connection;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

/** Once credits are added to an account, what waits for credits on any of its organisations is due now (sc-3932). */
final readonly class HeldForCredits
{
    public function __construct(
        private Connection $connection,
        private ReleaseHeldForCredits $releaseHeldForCredits,
    ) {
    }

    public function release(Uuid $accountId): void
    {
        $organisations = Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn('SELECT organisation_id FROM subscriptions WHERE billing_account_id = :account', ['account' => $accountId->toRfc4122()]));

        if ([] === $organisations) {
            return;
        }

        $this->releaseHeldForCredits->releaseForOrganisations($organisations);
    }
}
