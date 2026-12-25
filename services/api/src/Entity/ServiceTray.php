<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Interfaces\ServiceAttributionInterface;
use App\Enum\PlateStep;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Psl\Iter;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/**
 * Whole plates for one table, carried by one waiter (sc-4005). Made when it starts; a started tray is its waiter's, and nobody's once who they were is erased (sc-207713).
 *
 * @phpstan-type TrayStep array{step: string, at: string, by: ?string, from?: ?string, to?: ?string}
 */
#[ORM\Entity]
#[ORM\Table(name: 'service_trays')]
#[ORM\Index(name: 'idx_service_tray_event', columns: ['event_id'])]
class ServiceTray implements ServiceAttributionInterface
{
    /** Kept among the tray's steps beside sc-4005's, so an undo of either puts the pause back as it was (sc-1361). */
    public const string PAUSE = 'pause';

    public const string CARRY_ON = 'carryOn';

    /** A lead's Give to… (sc-34107): the tray changes hands with its stops, marks and stages, and its pause ends. */
    public const string GIVE = 'give';

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    /** The course it was started for; an owed plate of an earlier course may ride it too. */
    #[ORM\ManyToOne(targetEntity: MenuCourse::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private MenuCourse $course;

    #[ORM\Column(type: Types::STRING, length: 80)]
    private string $tableKey;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $waiter;

    /** @var list<TrayStep> */
    #[ORM\Column(type: Types::JSON)]
    private array $steps;

    public function __construct(MenuCourse $course, string $tableKey, User $waiter, DateTimeImmutable $at)
    {
        $this->id = Uuid::v7();
        $this->event = $course->getEvent();
        $this->course = $course;
        $this->tableKey = $tableKey;
        $this->waiter = $waiter;
        $this->steps = [self::step(PlateStep::Start, $at, $waiter)];
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getCourse(): MenuCourse
    {
        return $this->course;
    }

    public function getTableKey(): string
    {
        return $this->tableKey;
    }

    public function getWaiter(): ?User
    {
        return $this->waiter;
    }

    /** @return list<TrayStep> */
    public function getSteps(): array
    {
        return $this->steps;
    }

    public function stepped(PlateStep $step, DateTimeImmutable $at, User $by): void
    {
        $this->steps[] = self::step($step, $at, $by);
    }

    public function pause(DateTimeImmutable $at, User $by): void
    {
        $this->steps[] = ['step' => self::PAUSE, 'at' => $at->format(\DATE_RFC3339_EXTENDED), 'by' => $by->getId()->toRfc4122()];
    }

    public function carryOn(DateTimeImmutable $at, User $by): void
    {
        $this->steps[] = ['step' => self::CARRY_ON, 'at' => $at->format(\DATE_RFC3339_EXTENDED), 'by' => $by->getId()->toRfc4122()];
    }

    public function give(User $to, DateTimeImmutable $at, User $by): void
    {
        $this->steps[] = ['step' => self::GIVE, 'at' => $at->format(\DATE_RFC3339_EXTENDED), 'by' => $by->getId()->toRfc4122(), 'from' => $this->waiter?->getId()->toRfc4122(), 'to' => $to->getId()->toRfc4122()];
        $this->waiter = $to;
    }

    /** One whose waiter is erased (sc-207713) is anyone's who works the service, so it can still be finished. */
    public function isWith(User $user): bool
    {
        return null === $this->waiter || $this->waiter->getId()->equals($user->getId());
    }

    public function isStillWith(string $waiterId): bool
    {
        return null === $this->waiter || $this->waiter->getId()->toRfc4122() === $waiterId;
    }

    /** @return TrayStep|null the last Give to…, while the tray is still the waiter it was given to */
    public function given(): ?array
    {
        foreach (Vec\reverse($this->steps) as $step) {
            if (self::GIVE === $step['step']) {
                return null !== $this->waiter && ($step['to'] ?? null) === $this->waiter->getId()->toRfc4122() ? $step : null;
            }
        }

        return null;
    }

    /** Whether the tray was once the user's and has since been given to somebody else. */
    public function wasGivenAwayFrom(User $user): bool
    {
        $id = $user->getId()->toRfc4122();

        return $id !== $this->waiter?->getId()->toRfc4122()
            && Iter\any($this->steps, static fn (array $step): bool => self::GIVE === $step['step'] && ($step['from'] ?? null) === $id);
    }

    /** @return TrayStep|null the pause it is under, until Carry on or Give to… */
    public function pausedSince(): ?array
    {
        foreach (Vec\reverse($this->steps) as $step) {
            if (self::CARRY_ON === $step['step'] || self::GIVE === $step['step']) {
                return null;
            }

            if (self::PAUSE === $step['step']) {
                return $step;
            }
        }

        return null;
    }

    /** @return list<TrayStep> what undo puts back */
    public function snapshot(): array
    {
        return $this->steps;
    }

    /** @param list<TrayStep> $steps */
    public function restore(array $steps): void
    {
        $this->steps = $steps;
    }

    /** @return array{step: string, at: string, by: string} */
    public static function step(PlateStep $step, DateTimeImmutable $at, User $by): array
    {
        return ['step' => $step->value, 'at' => $at->format(\DATE_RFC3339_EXTENDED), 'by' => $by->getId()->toRfc4122()];
    }

    public function clearAttribution(): void
    {
        $this->waiter = null;
        $this->steps = self::unattributed($this->steps);
    }

    /**
     * @param list<TrayStep> $steps
     *
     * @return list<TrayStep>
     */
    public static function unattributed(array $steps): array
    {
        return Vec\map($steps, static fn (array $step): array => [
            ...$step,
            'by' => null,
            ...Iter\contains_key($step, 'from') ? ['from' => null] : [],
            ...Iter\contains_key($step, 'to') ? ['to' => null] : [],
        ]);
    }
}
