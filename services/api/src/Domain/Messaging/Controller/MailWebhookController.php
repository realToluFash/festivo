<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Controller;

use App\Domain\Messaging\Exception\MailProviderUnavailable;
use App\Domain\Messaging\Interfaces\SnsEndpointInterface;
use App\Domain\Messaging\Webhook\MailWebhook;
use App\Domain\Messaging\Webhook\SesEventReader;
use App\Domain\Messaging\Webhook\SnsGate;
use App\Http\Access\Policy\PublicAccess;
use Psl\Json;
use Psl\Type;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** SES's delivery reports (sc-4332), through the SNS topic its configuration sets publish to. */
#[PublicAccess]
final readonly class MailWebhookController
{
    public function __construct(
        private SnsGate $snsGate,
        private SnsEndpointInterface $snsEndpoint,
        private MailWebhook $mailWebhook,
        #[Autowire(env: 'MAIL_EVENTS_TOPIC_ARN')]
        private string $topicArn,
    ) {
    }

    #[Route('/api/webhooks/mail', name: 'webhook_mail', methods: ['POST'])]
    public function report(Request $request): Response
    {
        try {
            $message = $this->snsGate->admit($request->getContent(), $this->topicArn);

            if (null === $message) {
                return new Response(null, Response::HTTP_UNAUTHORIZED);
            }

            if (null !== $message->subscribeUrl) {
                $this->snsEndpoint->confirm($message->subscribeUrl);
            }
        } catch (MailProviderUnavailable) {
            return new Response(null, Response::HTTP_SERVICE_UNAVAILABLE);
        }

        if ('' === $message->body) {
            return new Response(null, Response::HTTP_OK);
        }

        try {
            $event = SesEventReader::read(Type\dict(Type\array_key(), Type\mixed())->coerce(Json\decode($message->body)));
        } catch (Json\Exception\DecodeException|Type\Exception\CoercionException) {
            // SES's test message to a new destination is prose.
            return new Response(null, Response::HTTP_OK);
        }

        if (null !== $event) {
            $this->mailWebhook->receive($event);
        }

        return new Response(null, Response::HTTP_OK);
    }
}
