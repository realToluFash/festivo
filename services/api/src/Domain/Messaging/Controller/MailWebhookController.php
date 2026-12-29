<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Controller;

use App\Domain\Messaging\Webhook\MailProviderGate;
use App\Domain\Messaging\Webhook\MailWebhook;
use App\Http\Access\Policy\PublicAccess;
use Psl\Json;
use Psl\Type;
use SensitiveParameter;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Throwable;

/** Postmark's delivery reports (sc-4332), admitted by MailProviderGate. */
#[PublicAccess]
final readonly class MailWebhookController
{
    public function __construct(
        private MailWebhook $mailWebhook,
        private MailProviderGate $mailProviderGate,
        #[SensitiveParameter]
        private string $secret,
    ) {
    }

    #[Route('/api/webhooks/mail', name: 'webhook_mail', methods: ['POST'])]
    public function report(Request $request): Response
    {
        if (!$this->mailProviderGate->admits($request, $this->secret)) {
            return new Response(null, Response::HTTP_UNAUTHORIZED, ['WWW-Authenticate' => 'Basic realm="mail webhook"']);
        }

        try {
            $report = Type\dict(Type\array_key(), Type\mixed())->coerce(Json\decode($request->getContent()));
            $this->mailWebhook->receive($report);
        } catch (Throwable) {
            return new Response(null, Response::HTTP_BAD_REQUEST);
        }

        return new Response(null, Response::HTTP_OK);
    }
}
