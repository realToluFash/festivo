<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Messaging\Conversations\InboundRecorder;
use App\Domain\Messaging\Conversations\Model\InboundMatch;
use App\Domain\Messaging\GuestReplies\GuestReplyRecorder;
use App\Enum\ErrorCode;
use App\Enum\InboundChannel;
use App\Enum\InboundKind;
use App\Enum\RealtimeTopic;
use App\Http\Exception\ApiException;
use App\Http\LinkTokens;
use App\Realtime\RealtimePublisher;
use App\Repository\GuestRepository;
use App\Repository\InboundMessageRepository;
use DateInterval;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Math;
use Psl\Str;
use Psr\Clock\ClockInterface;
use SensitiveParameter;

final readonly class GuestPageMessageSender
{
    private const int TOKEN_LIMIT = 5;
    private const int EVENT_LIMIT = 100;
    private const int BODY_LIMIT = 1000;
    private const string WINDOW = 'PT60M';

    public function __construct(
        private GuestRepository $guestRepository,
        private EntityManagerInterface $entityManager,
        private Connection $connection,
        private InboundMessageRepository $inboundMessageRepository,
        private InboundRecorder $inboundRecorder,
        private GuestReplyRecorder $guestReplyRecorder,
        private RealtimePublisher $realtimePublisher,
        private ClockInterface $clock,
    ) {
    }

    public function send(#[SensitiveParameter] string $token, string $body): DateTimeImmutable
    {
        $guest = $this->guestRepository->findOneByLink($token) ?? throw ApiException::notFound('access.not_found');
        $event = $guest->getEvent();
        $eventId = $event->getId()->toRfc4122();
        $guestId = $guest->getId()->toRfc4122();
        $receivedAt = $this->connection->transactional(function () use ($event, $eventId, $guest, $guestId, $token, $body): DateTimeImmutable {
            $this->entityManager->refresh($event, LockMode::PESSIMISTIC_WRITE);
            $this->entityManager->refresh($guest);
            if ($this->guestRepository->findOneByLink($token)?->getId()->toRfc4122() !== $guestId) {
                throw ApiException::notFound('access.not_found');
            }

            $now = $this->clock->now();
            if (!GuestPageWriting::allowed($guest, $now)) {
                throw ApiException::forbidden();
            }

            if ('' === Str\trim($body) || self::BODY_LIMIT < Str\length($body)) {
                throw ApiException::validation([
                    ['propertyPath' => 'body', 'message' => 'validation.invalid_shape', 'code' => 'invalid_shape'],
                ]);
            }

            $tokenHash = LinkTokens::hash($token);
            $window = new DateInterval(self::WINDOW);
            $cutoff = $now->sub($window);
            $eventOldest = $this->inboundMessageRepository->countedPageMessageAt($eventId, $cutoff, self::EVENT_LIMIT);
            $tokenOldest = $this->inboundMessageRepository->countedPageMessageAt($eventId, $cutoff, self::TOKEN_LIMIT, $tokenHash);
            if (null !== $eventOldest || null !== $tokenOldest) {
                $reopensAt = Math\maxva($eventOldest?->add($window)->getTimestamp() ?? 0, $tokenOldest?->add($window)->getTimestamp() ?? 0);
                throw new ApiException(ErrorCode::TooManyAttempts, headers: ['Retry-After' => (string) ($reopensAt - $now->getTimestamp())]);
            }

            $message = $this->inboundRecorder->record(
                new InboundMatch($eventId, $guestId, 1),
                InboundChannel::Page,
                InboundKind::Message,
                '',
                $body,
                pageTokenHash: $tokenHash,
            ) ?? throw new LogicException('Page messages have no provider id.');

            $this->guestReplyRecorder->pageMessage($event, $message->getReceivedAt());

            return $message->getReceivedAt();
        });

        $this->realtimePublisher->publish(RealtimeTopic::EventReplies, $eventId, []);

        return $receivedAt;
    }
}
