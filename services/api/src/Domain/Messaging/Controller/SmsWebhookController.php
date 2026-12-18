<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Controller;

use App\Domain\Messaging\Conversations\InboundReceiver;
use App\Domain\Messaging\Interfaces\SmsRequestSignatureInterface;
use App\Domain\Messaging\Sms\SmsKeywordAnswerer;
use App\Domain\Messaging\Webhook\SmsStatusWebhook;
use App\Http\Access\Policy\PublicAccess;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** What Twilio posts to Soirely (sc-3946): anything its signature does not sign is refused with 403 and changes nothing. */
#[PublicAccess]
final readonly class SmsWebhookController
{
    public function __construct(
        private SmsRequestSignatureInterface $smsRequestSignature,
        private SmsKeywordAnswerer $smsKeywordAnswerer,
        private SmsStatusWebhook $smsStatusWebhook,
        private InboundReceiver $inboundReceiver,
    ) {
    }

    /** Twilio's status callback for a text Soirely sent; it wants a 2xx whatever the report changed. */
    #[Route('/api/webhooks/sms/status', name: 'webhook_sms_status', methods: ['POST'])]
    public function status(Request $request): Response
    {
        if (!$this->smsRequestSignature->signs($request)) {
            return new Response(null, Response::HTTP_FORBIDDEN);
        }

        $code = $request->request->getString('ErrorCode');
        $this->smsStatusWebhook->receive($request->request->getString('MessageSid'), $request->request->getString('MessageStatus'), '' === $code ? null : $code);

        return new Response(null, Response::HTTP_NO_CONTENT);
    }

    /** The reply goes back as TwiML, so one text in is answered at most once; what the guest wrote lands on them (sc-3976), and an unsigned text gets a 401 and changes nothing. */
    #[Route('/api/webhooks/sms/inbound', name: 'webhook_sms_inbound', methods: ['POST'])]
    public function inbound(Request $request): Response
    {
        if (!$this->smsRequestSignature->signs($request)) {
            return new Response(null, Response::HTTP_UNAUTHORIZED);
        }

        $from = $request->request->getString('From');
        $body = $request->request->getString('Body');
        $reply = '' === $from ? null : $this->smsKeywordAnswerer->answer($from, $body);

        if ('' !== $from) {
            $sid = $request->request->getString('MessageSid');
            $this->inboundReceiver->text($from, $body, '' === $sid ? null : $sid);
        }
        $message = null === $reply ? '' : '<Message>' . \htmlspecialchars($reply, \ENT_XML1) . '</Message>';

        return new Response('<?xml version="1.0" encoding="UTF-8"?><Response>' . $message . '</Response>', Response::HTTP_OK, ['Content-Type' => 'text/xml; charset=UTF-8']);
    }
}
