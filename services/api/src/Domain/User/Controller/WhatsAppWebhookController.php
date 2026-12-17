<?php

declare(strict_types=1);

namespace App\Domain\User\Controller;

use App\Domain\Messaging\Channel\WhatsAppPaymentRefusal;
use App\Domain\Messaging\Conversations\InboundReceiver;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Domain\Messaging\Sms\SmsKeywordReader;
use App\Domain\Messaging\Webhook\WhatsAppStatusWebhook;
use App\Domain\Messaging\WhatsApp\WhatsAppInvitationAnswers;
use App\Domain\User\Verification\PhoneCodeDispatch;
use App\Enum\SmsKeywordAction;
use App\Http\Access\Policy\PublicAccess;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use SensitiveParameter;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** Meta's delivery reports for phone codes (sc-750) and guests' notices (sc-110578), its payment refusals for any message (sc-45470), STOP sent to Soirely's number, and what guests write (sc-3976): signed with the app secret, or a 401. */
#[PublicAccess]
final readonly class WhatsAppWebhookController
{
    public function __construct(
        private PhoneCodeDispatch $phoneCodeDispatch,
        private WhatsAppPaymentRefusal $paymentRefusal,
        private WhatsAppStatusWebhook $whatsAppStatusWebhook,
        private WhatsAppConsents $whatsAppConsents,
        private InboundReceiver $inboundReceiver,
        private WhatsAppInvitationAnswers $invitationAnswers,
        #[SensitiveParameter]
        private string $verifyToken,
        #[SensitiveParameter]
        private string $appSecret,
    ) {
    }

    /** Meta's subscription check: echo the challenge for our own verify token. */
    #[Route('/api/webhooks/whatsapp', name: 'webhook_whatsapp_verify', methods: ['GET'])]
    public function verify(Request $request): Response
    {
        $ours = 'subscribe' === $request->query->get('hub_mode') && '' !== $this->verifyToken
            && \hash_equals($this->verifyToken, (string) $request->query->get('hub_verify_token'));

        return $ours
            ? new Response((string) $request->query->get('hub_challenge'), Response::HTTP_OK, ['Content-Type' => 'text/plain'])
            : new Response(null, Response::HTTP_FORBIDDEN);
    }

    #[Route('/api/webhooks/whatsapp', name: 'webhook_whatsapp', methods: ['POST'])]
    public function report(Request $request): Response
    {
        $raw = $request->getContent();
        $signature = 'sha256=' . \hash_hmac('sha256', $raw, $this->appSecret);

        if ('' === $this->appSecret || !\hash_equals($signature, (string) $request->headers->get('X-Hub-Signature-256'))) {
            return new Response(null, Response::HTTP_UNAUTHORIZED);
        }

        $changes = Type\shape(['entry' => Type\vec(Type\shape(['changes' => Type\vec(Type\shape(['value' => Type\mixed()], true))], true))], true);
        $statuses = Type\shape(['statuses' => Type\optional(Type\vec(Type\shape([
            'id' => Type\string(),
            'status' => Type\string(),
            'pricing' => Type\optional(Type\shape([
                'category' => Type\optional(Type\string()),
                'billable' => Type\optional(Type\bool()),
            ], true)),
            'errors' => Type\optional(Type\vec(Type\shape([
                'code' => Type\optional(Type\int()),
                'title' => Type\optional(Type\string()),
                'message' => Type\optional(Type\string()),
            ], true))),
        ], true)))], true);
        $messages = Type\shape(['messages' => Type\optional(Type\vec(Type\shape([
            'from' => Type\string(),
            'id' => Type\optional(Type\string()),
            'type' => Type\string(),
            'timestamp' => Type\optional(Type\string()),
            'text' => Type\optional(Type\shape(['body' => Type\string()], true)),
            'button' => Type\optional(Type\shape(['payload' => Type\optional(Type\string())], true)),
            'context' => Type\optional(Type\mixed()),
        ], true)))], true);

        foreach ($changes->coerce(Json\decode($raw))['entry'] as $entry) {
            foreach ($entry['changes'] as $change) {
                foreach ($statuses->coerce($change['value'])['statuses'] ?? [] as $status) {
                    if ('failed' === $status['status']) {
                        $this->paymentRefusal->noticeAmong($status['id'], $status['errors'] ?? []);
                    }

                    $this->phoneCodeDispatch->reported($status['id'], $status['status']);
                    $code = $status['errors'][0]['code'] ?? null;
                    $this->whatsAppStatusWebhook->receive(
                        $status['id'],
                        $status['status'],
                        $status['pricing']['category'] ?? null,
                        null === $code ? null : (string) $code,
                        $status['pricing']['billable'] ?? true,
                    );
                }

                foreach ($messages->coerce($change['value'])['messages'] ?? [] as $message) {
                    $keyword = 'text' === $message['type'] ? SmsKeywordReader::read($message['text']['body'] ?? '') : null;

                    $from = '+' . Str\trim_left($message['from'], '+');

                    if ('button' === $message['type']) {
                        $stamp = $message['timestamp'] ?? '';
                        $this->invitationAnswers->accept($from, $message['button']['payload'] ?? '', $message['id'] ?? '', Regex\matches($stamp, '/^[0-9]{1,10}$/D') ? (int) $stamp : null);

                        continue;
                    }

                    if (SmsKeywordAction::Stop === $keyword?->action) {
                        $this->whatsAppConsents->stopEverywhere($from);
                    }

                    $context = Type\shape(['id' => Type\optional(Type\string())], true)->coerce($message['context'] ?? []);
                    $this->inboundReceiver->whatsApp($from, 'text' === $message['type'] ? $message['text']['body'] ?? '' : null, $message['id'] ?? null, $context['id'] ?? null);
                }
            }
        }

        return new Response(null, Response::HTTP_OK);
    }
}
