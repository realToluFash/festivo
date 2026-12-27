<?php

declare(strict_types=1);

namespace App\Domain\Staff\Link\Text\Model;

/** sc-3931's check before a staff link text goes (sc-77904): who it texts and passes by, the SMS messages the credits pay for and what they use, and how many wait for credits or for 09:00 their time. Someone in a country no text can be priced for is in `unpriced` alone, and `rates` goes back with the send (sc-148721). */
final readonly class StaffTextCheck
{
    public function __construct(
        public int $people,
        public int $noMobile,
        public int $stopped,
        public int $messages,
        public int $credits,
        public int $creditsAfter,
        public int $waitForCredits,
        public int $quiet,
        public ?string $quietUntil,
        public int $unpriced,
        public ?string $rates,
    ) {
    }

    /** @return array<string, mixed> */
    public function toArray(): array
    {
        return [
            'people' => $this->people,
            'noMobile' => $this->noMobile,
            'stopped' => $this->stopped,
            'messages' => $this->messages,
            'credits' => ['used' => $this->credits, 'after' => $this->creditsAfter],
            'waitForCredits' => $this->waitForCredits,
            'quiet' => 0 === $this->quiet ? null : ['people' => $this->quiet, 'until' => $this->quietUntil],
            'unpriced' => $this->unpriced,
            'rates' => $this->rates,
        ];
    }
}
