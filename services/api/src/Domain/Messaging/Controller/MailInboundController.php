<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Controller;

use App\Domain\Messaging\Conversations\InboundMailReceiver;
use App\Domain\Messaging\Exception\MailProviderUnavailable;
use App\Domain\Messaging\Interfaces\SnsEndpointInterface;
use App\Domain\Messaging\Webhook\SnsGate;
use App\Http\Access\Policy\PublicAccess;
use Psl\Json;
use Psl\Type;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** Guests' replies by email (sc-3976), through the SNS topic SES's receipt rule publishes to. Mail that names no event, or fails the spam or virus check, is answered 200 and dropped, so SNS does not send it again. */
#[PublicAccess]
final readonly class MailInboundController
{
    public function __construct(
        private SnsGate $snsGate,
        private SnsEndpointInterface $snsEndpoint,
        private InboundMailReceiver $inboundMailReceiver,
        #[Autowire(env: 'MAIL_INBOUND_TOPIC_ARN')]
        private string $topicArn,
    ) {
    }

    #[Route('/api/webhooks/mail/inbound', name: 'webhook_mail_inbound', methods: ['POST'])]
    public function receive(Request $request): Response
    {
        try {
            $message = $this->snsGate->admit($request->getContent(), $this->topicArn);

            if (null === $message) {
                return new Response(null, Response::HTTP_UNAUTHORIZED);
            }

            if (null !== $message->subscribeUrl) {
                $this->snsEndpoint->confirm($message->subscribeUrl);
            }

            if ('' !== $message->body) {
                $this->inboundMailReceiver->receive(Type\dict(Type\array_key(), Type\mixed())->coerce(Json\decode($message->body)));
            }
        } catch (MailProviderUnavailable) {
            return new Response(null, Response::HTTP_SERVICE_UNAVAILABLE);
        } catch (Json\Exception\DecodeException|Type\Exception\CoercionException) {
            return new Response(null, Response::HTTP_OK);
        }

        return new Response(null, Response::HTTP_OK);
    }
}
