<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp\Identity;

use App\Domain\Messaging\WhatsApp\Identity\Model\WhatsAppUserId;
use App\Domain\User\Interfaces\WhatsAppSenderInterface;
use App\Http\AfterResponse;
use DateTimeImmutable;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use RuntimeException;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

/** The one reply to a STOP Soirely cannot match to a guest (sc-206510): how to turn WhatsApp off themselves, on the number they wrote to, charged to no organisation. */
final readonly class UnmatchedStopAnswerer
{
    public const string KEY = 'whatsapp.unmatched_stop';

    public function __construct(
        private WhatsAppIdentities $whatsAppIdentities,
        private WhatsAppSenderInterface $whatsAppSender,
        private AfterResponse $afterResponse,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
        private LoggerInterface $logger,
    ) {
    }

    public function answer(WhatsAppUserId $userId, string $phoneNumberId, string $locale, DateTimeImmutable $stoppedAt): void
    {
        $this->afterResponse->defer(function () use ($userId, $phoneNumberId, $locale, $stoppedAt): void {
            if ($stoppedAt->modify('+24 hours') <= $this->clock->now() || !$this->whatsAppIdentities->claimAnswer($userId)) {
                return;
            }

            try {
                $this->whatsAppSender->replyToUserId($phoneNumberId, $userId->id, $this->translator->trans(self::KEY, locale: $locale));
            } catch (ExceptionInterface $unanswered) {
                // It may have arrived: a second reply would be one too many.
                $this->logger->warning('Meta did not say whether an unmatched STOP was answered.', ['exception_class' => $unanswered::class]);
            } catch (RuntimeException $refused) {
                $this->whatsAppIdentities->returnAnswer($userId);
                $this->logger->warning('Meta refused the answer to an unmatched STOP.', ['exception_class' => $refused::class]);
            }
        });
    }
}
