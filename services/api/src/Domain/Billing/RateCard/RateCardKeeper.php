<?php

declare(strict_types=1);

namespace App\Domain\Billing\RateCard;

use App\Audit\Auditor;
use App\Domain\Billing\RateCard\Exception\RateCardRefused;
use App\Entity\WhatsAppRateCard;
use App\Enum\Actor;
use App\Repository\WhatsAppRateCardRepository;
use DateTimeImmutable;
use DateTimeInterface;
use DateTimeZone;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Str;
use Psr\Clock\ClockInterface;

/** Every staff action on Meta's WhatsApp rate cards, each audited (sc-149052). */
final readonly class RateCardKeeper
{
    public const string LOADED = 'whatsapp_rate_card.loaded';
    public const string WITHDRAWN = 'whatsapp_rate_card.withdrawn';
    public const string SUBJECT = 'WhatsAppRateCard';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private WhatsAppRateCardRepository $whatsAppRateCardRepository,
        private Auditor $auditor,
        private ClockInterface $clock,
    ) {
    }

    /**
     * The card a load would keep, every check run and nothing written.
     *
     * @throws RateCardRefused naming the first problem found
     */
    public function read(mixed $card, DateTimeImmutable $effectiveOn, string $note = '', string $agent = ''): WhatsAppRateCard
    {
        $markets = RateCardParser::markets($card);

        if (null !== $this->whatsAppRateCardRepository->findOneEffectiveOn($effectiveOn)) {
            throw new RateCardRefused(Str\format('A card is already effective on %s.', $effectiveOn->format('Y-m-d')));
        }

        $now = $this->now();

        return new WhatsAppRateCard($effectiveOn, $effectiveOn > $now ? $effectiveOn : $now, $markets, Str\trim($note), Str\trim($agent), $now);
    }

    public function load(mixed $card, DateTimeImmutable $effectiveOn, string $note, string $agent): WhatsAppRateCard
    {
        self::signed($agent, $note);
        $loaded = $this->read($card, $effectiveOn, $note, $agent);

        $this->entityManager->wrapInTransaction(function () use ($loaded): void {
            $this->entityManager->persist($loaded);
            $this->auditor->record(self::LOADED, self::SUBJECT, $loaded->getId(), Actor::Agent, null, $loaded->getLoadedBy(), [
                'effectiveOn' => [null, $loaded->getEffectiveOn()->format('Y-m-d')],
                'appliesFrom' => [null, $loaded->getAppliesFrom()->format(DateTimeInterface::ATOM)],
                'note' => [null, $loaded->getNote()],
            ]);
        });

        return $loaded;
    }

    /** Only before it applies: what a message was priced from is kept. */
    public function withdraw(WhatsAppRateCard $card, string $reason, string $agent): void
    {
        self::signed($agent, $reason);

        if ($card->getAppliesFrom() <= $this->clock->now()) {
            throw new RateCardRefused(Str\format('The card effective %s is in force or has been, so it cannot be withdrawn. Load a new card instead.', $card->getEffectiveOn()->format('Y-m-d')));
        }

        $this->entityManager->wrapInTransaction(function () use ($card, $reason, $agent): void {
            $this->auditor->record(self::WITHDRAWN, self::SUBJECT, $card->getId(), Actor::Agent, null, Str\trim($agent), [
                'effectiveOn' => [$card->getEffectiveOn()->format('Y-m-d'), null],
                'reason' => [null, Str\trim($reason)],
            ]);
            $this->entityManager->remove($card);
        });
    }

    private static function signed(string $agent, string $why): void
    {
        if ('' === Str\trim($agent)) {
            throw new RateCardRefused('Name the member of staff doing this.');
        }

        if ('' === Str\trim($why)) {
            throw new RateCardRefused('Say why, as the audit trail records it.');
        }
    }

    /** In whole seconds, as the columns keep them. */
    private function now(): DateTimeImmutable
    {
        $now = $this->clock->now()->setTimezone(new DateTimeZone('UTC'));

        return $now->setTime((int) $now->format('G'), (int) $now->format('i'), (int) $now->format('s'));
    }
}
