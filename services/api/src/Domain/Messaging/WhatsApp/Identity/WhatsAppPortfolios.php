<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp\Identity;

use App\Domain\Messaging\WhatsApp\Identity\Model\WhatsAppUserId;
use Psl\Regex;
use Psl\Str;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** Which Meta business portfolio each of Soirely's WhatsApp numbers is in (sc-206510). Meta's webhooks never name it, so a number not listed is a scope of its own and shares no ID. */
final readonly class WhatsAppPortfolios
{
    private const string USER_ID = '/^[A-Z]{2}\.[A-Za-z0-9]{1,128}$/D';

    public function __construct(
        /** `phone number id=portfolio` pairs, with commas between */
        #[Autowire(env: 'WHATSAPP_PORTFOLIO_NUMBERS')]
        private string $numbers,
        #[Autowire(env: 'WHATSAPP_PHONE_NUMBER_ID')]
        private string $sendingNumberId,
    ) {
    }

    /** Null when Meta sent no usable ID, or did not say which of Soirely's numbers it came through. */
    public function userId(mixed $phoneNumberId, mixed $userId): ?WhatsAppUserId
    {
        if (!\is_string($phoneNumberId) || !Regex\matches($phoneNumberId, '/^[A-Za-z0-9_-]{1,64}$/D') || !\is_string($userId) || !Regex\matches($userId, self::USER_ID)) {
            return null;
        }

        return new WhatsAppUserId($this->portfolioOf($phoneNumberId), $userId);
    }

    /** Whether Soirely's guest messages go from this portfolio, so that its receipts can speak for them. */
    public function sends(WhatsAppUserId $userId): bool
    {
        return $userId->portfolio === $this->portfolioOf($this->sendingNumberId);
    }

    private function portfolioOf(string $phoneNumberId): string
    {
        foreach (Str\split($this->numbers, ',') as $pair) {
            $parts = Str\split($pair, '=', 2);

            if ($phoneNumberId === Str\trim($parts[0]) && '' !== Str\trim($parts[1] ?? '')) {
                return 'portfolio:' . Str\trim($parts[1]);
            }
        }

        return 'number:' . $phoneNumberId;
    }
}
