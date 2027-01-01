<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Cue\Texts;

use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\User\Model\AccountDeletionAccepted;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\Uid\Uuid;

/** Cue texts to a number verified on an account being deleted (sc-206806). The host's schedule and the cue link stay as they are, and no STOP is recorded. */
final readonly class CueRecipientEraser
{
    public function __construct(
        private CueTexts $cueTexts,
        private GuestSuppressions $guestSuppressions,
        private UsageMeter $usageMeter,
        private Connection $connection,
    ) {
    }

    #[AsEventListener]
    public function accepted(AccountDeletionAccepted $accepted): void
    {
        $this->stop($accepted->numbers);
    }

    /**
     * A copy is found by its number's hash: the delivery loses the number once charged, and the sign-up may have ended. The copy keeps its row and its 28 days.
     *
     * @param list<string> $numbers
     */
    public function forget(array $numbers): void
    {
        if ([] === $numbers) {
            return;
        }

        $this->stop($numbers);
        $copies = Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            "SELECT id FROM scheduled_notifications WHERE type IN (:types) AND payload ->> 'numberHash' IN (:hashes) FOR UPDATE",
            ['types' => [CueTextNotice::NAME, CueCorrectionNotice::NAME], 'hashes' => Vec\map($numbers, $this->guestSuppressions->hashOf(...))],
            ['types' => ArrayParameterType::STRING, 'hashes' => ArrayParameterType::STRING],
        ));

        if ([] === $copies) {
            return;
        }

        $holds = Type\vec(Type\nullable(Type\string()))->coerce($this->connection->fetchFirstColumn(
            'DELETE FROM notification_deliveries WHERE scheduled_notification_id IN (:copies) RETURNING usage_reservation_id',
            ['copies' => $copies],
            ['copies' => ArrayParameterType::STRING],
        ));

        // With its delivery gone, no report can settle what a text still has set aside.
        foreach (Vec\filter_nulls($holds) as $hold) {
            $this->usageMeter->release(Uuid::fromString($hold));
        }

        $this->connection->executeStatement(
            "UPDATE scheduled_notifications SET payload = jsonb_set(payload, '{name}', '\"\"', false) - 'numberHash' WHERE id IN (:copies)",
            ['copies' => $copies],
            ['copies' => ArrayParameterType::STRING],
        );
    }

    /** @param list<string> $numbers */
    private function stop(array $numbers): void
    {
        foreach ($numbers as $number) {
            $this->cueTexts->stoppedByNumber($number);
        }
    }
}
