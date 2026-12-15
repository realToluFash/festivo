<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Controller;

use App\Domain\Messaging\Conversations\InboundMailReader;
use App\Domain\Messaging\Conversations\InboundReceiver;
use App\Domain\Messaging\Webhook\MailProviderGate;
use App\Http\Access\Policy\PublicAccess;
use Psl\Json;
use Psl\Type;
use SensitiveParameter;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Throwable;

/** Guests' replies by email (sc-3976), admitted by MailProviderGate with credentials of their own; mail to an address that names no event is answered 200 and dropped, so the provider does not retry it. */
#[PublicAccess]
final readonly class MailInboundController
{
    public function __construct(
        private InboundReceiver $inboundReceiver,
        private MailProviderGate $mailProviderGate,
        #[SensitiveParameter]
        private string $secret,
    ) {
    }

    #[Route('/api/webhooks/mail/inbound', name: 'webhook_mail_inbound', methods: ['POST'])]
    public function receive(Request $request): Response
    {
        if (!$this->mailProviderGate->admits($request, $this->secret)) {
            return new Response(null, Response::HTTP_UNAUTHORIZED, ['WWW-Authenticate' => 'Basic realm="mail inbound"']);
        }

        try {
            $mail = InboundMailReader::read(Type\dict(Type\array_key(), Type\mixed())->coerce(Json\decode($request->getContent())));
        } catch (Throwable) {
            return new Response(null, Response::HTTP_BAD_REQUEST);
        }

        if (null !== $mail) {
            $this->inboundReceiver->mail($mail);
        }

        return new Response(null, Response::HTTP_OK);
    }
}
