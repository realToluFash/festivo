<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Sms;

use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Psl\Dict;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** Whether no text from an organisation has yet gone to a number, so the one going now ends with how to stop them (sc-3946, sc-139678): a text waiting or held has not gone, and a text is rendered as it goes. */
final readonly class FirstTexts
{
    public function __construct(
        private Connection $connection,
    ) {
    }

    public function isFirst(Uuid $organisation, string $number): bool
    {
        return [] === $this->texted($organisation, [$number]);
    }

    /**
     * @param list<string> $numbers
     *
     * @return array<string, bool> by number, whether the text going to it now is the first
     */
    public function among(Uuid $organisation, array $numbers): array
    {
        $numbers = Vec\unique($numbers);
        $texted = Dict\flip($this->texted($organisation, $numbers));

        return Dict\from_keys($numbers, static fn (string $number): bool => !isset($texted[$number]));
    }

    /**
     * @param list<string> $numbers
     *
     * @return list<string>
     */
    private function texted(Uuid $organisation, array $numbers): array
    {
        return [] === $numbers ? [] : Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            <<<'SQL'
                SELECT DISTINCT d.address
                FROM notification_deliveries d
                JOIN events e ON e.id = d.event_id
                WHERE d.channel = :sms AND d.address IN (:numbers) AND d.status = :sent AND e.organisation_id = :organisation
                SQL,
            [
                'sms' => NotificationChannel::Sms->value,
                'numbers' => $numbers,
                'sent' => NotificationDeliveryStatus::Sent->value,
                'organisation' => $organisation->toRfc4122(),
            ],
            ['numbers' => ArrayParameterType::STRING],
        ));
    }
}
