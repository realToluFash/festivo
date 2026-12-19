<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Assistant;

use App\AI\Interfaces\AssistantSwitchInterface;
use App\Audit\Auditor;
use App\Domain\Organisation\Members\OwnerCheck;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\Actor;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** Settings › Data and control › Assistant (sc-3991): on every plan, on until an Owner turns it off, every change audited. */
final readonly class AssistantSwitch implements AssistantSwitchInterface
{
    public const string SUBJECT = 'Organisation';

    public const string TURNED_ON = 'assistant.turned_on';

    public const string TURNED_OFF = 'assistant.turned_off';

    public function __construct(
        private OwnerCheck $ownerCheck,
        private Auditor $auditor,
        private EntityManagerInterface $entityManager,
        private Connection $connection,
        private ClockInterface $clock,
        private SupportedRegions $supportedRegions,
    ) {
    }

    public function isOn(Uuid $organisationId): bool
    {
        $off = $this->connection->fetchOne(
            'SELECT COUNT(*) FROM organisations WHERE id = :id AND NOT assistant_on',
            ['id' => $organisationId->toRfc4122()],
        );

        return 0 === Type\int()->coerce($off);
    }

    public function notOfferedIn(Uuid $organisationId): ?string
    {
        $country = $this->connection->fetchOne(
            'SELECT country_code FROM organisations WHERE id = :id',
            ['id' => $organisationId->toRfc4122()],
        );

        if (false === $country) {
            return null;
        }

        $country = Type\string()->coerce($country);

        return $this->supportedRegions->serves($country) ? null : $country;
    }

    /** Refused `owner_required` to anyone but an Owner; the same position saved again changes nothing and audits nothing. */
    public function turn(Organisation $organisation, User $by, bool $on): void
    {
        $this->ownerCheck->require($organisation, $by, 'assistant.owner_required');

        $this->entityManager->wrapInTransaction(function () use ($organisation, $by, $on): void {
            $this->entityManager->lock($organisation, LockMode::PESSIMISTIC_WRITE);
            $this->entityManager->refresh($organisation);
            $was = $organisation->isAssistantOn();

            if ($was === $on) {
                return;
            }

            $organisation->setAssistantOn($on);
            $this->auditor->record($on ? self::TURNED_ON : self::TURNED_OFF, self::SUBJECT, $organisation->getId(), Actor::User, $by->getId(), $by->getName(), ['assistant' => [$was, $on]], $this->clock->now());
            $this->entityManager->flush();
        });
    }
}
