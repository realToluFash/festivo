<?php

declare(strict_types=1);

namespace App\Domain\User\Controller;

use App\Domain\Messaging\Channel\WhatsAppPaymentRefusal;
use App\Domain\Messaging\Conversations\InboundReceiver;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Domain\Messaging\Sms\SmsKeywordReader;
use App\Domain\Messaging\Webhook\WhatsAppStatusWebhook;
use App\Domain\Messaging\WhatsApp\Identity\NumberlessReceiver;
use App\Domain\Messaging\WhatsApp\Identity\WhatsAppIdentities;
use App\Domain\Messaging\WhatsApp\Identity\WhatsAppPortfolios;
use App\Domain\Messaging\WhatsApp\WhatsAppInvitationAnswers;
use App\Domain\User\Verification\PhoneCodeDispatch;
use App\Enum\SmsKeywordAction;
use App\Http\Access\Policy\PublicAccess;
use DateTimeImmutable;
use Psl\Iter;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psr\Clock\ClockInterface;
use SensitiveParameter;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** Meta's delivery reports for phone codes (sc-750) and guests' notices (sc-110578), its payment refusals for any message (sc-45470), STOP sent to Soirely's number, what guests write (sc-3976), and the WhatsApp IDs that stand in for a number Meta leaves out (sc-206510): signed with the app secret, or a 401. */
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
        private WhatsAppPortfolios $portfolios,
        private WhatsAppIdentities $whatsAppIdentities,
        private NumberlessReceiver $numberlessReceiver,
        private ClockInterface $clock,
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
            'recipient_id' => Type\optional(Type\mixed()),
            'recipient_user_id' => Type\optional(Type\mixed()),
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
            'from' => Type\optional(Type\mixed()),
            'from_user_id' => Type\optional(Type\mixed()),
            'id' => Type\optional(Type\string()),
            'type' => Type\string(),
            'timestamp' => Type\optional(Type\string()),
            'text' => Type\optional(Type\shape(['body' => Type\string()], true)),
            'button' => Type\optional(Type\shape(['payload' => Type\optional(Type\string())], true)),
            'context' => Type\optional(Type\mixed()),
            'system' => Type\optional(Type\shape(['user_id' => Type\optional(Type\mixed()), 'previous_user_id' => Type\optional(Type\mixed())], true)),
        ], true)))], true);

        $metadata = Type\shape(['metadata' => Type\optional(Type\shape(['phone_number_id' => Type\optional(Type\mixed())], true))], true);

        foreach ($changes->coerce(Json\decode($raw))['entry'] as $entry) {
            foreach ($entry['changes'] as $change) {
                $through = $metadata->coerce($change['value'])['metadata']['phone_number_id'] ?? null;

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

                    $reached = $this->portfolios->userId($through, $status['recipient_user_id'] ?? null);
                    $number = self::number($status['recipient_id'] ?? null);

                    if (null !== $reached && null !== $number && Iter\contains(['sent', 'delivered', 'read'], $status['status'])) {
                        $this->whatsAppIdentities->learn($reached, $status['id'], $number);
                    }
                }

                foreach ($messages->coerce($change['value'])['messages'] ?? [] as $message) {
                    $from = self::number($message['from'] ?? null);
                    $stamp = $message['timestamp'] ?? '';
                    $stamp = Regex\matches($stamp, '/^[0-9]{1,10}$/D') ? (int) $stamp : null;

                    if ('system' === $message['type']) {
                        $current = $this->portfolios->userId($through, $message['system']['user_id'] ?? null);

                        if (null !== $current) {
                            $this->whatsAppIdentities->changed($this->portfolios->userId($through, $message['system']['previous_user_id'] ?? null), $current, $from, $message['id'] ?? null, $this->at($stamp));
                        }

                        continue;
                    }

                    $context = Type\shape(['id' => Type\optional(Type\string())], true)->coerce($message['context'] ?? []);
                    $body = 'text' === $message['type'] ? $message['text']['body'] ?? '' : null;
                    $reference = 'button' === $message['type'] ? $message['button']['payload'] ?? '' : null;

                    if (null === $from) {
                        $sender = $this->portfolios->userId($through, $message['from_user_id'] ?? null);

                        match (true) {
                            null === $sender => null,
                            null !== $reference => $this->numberlessReceiver->tapped($sender, $reference, $message['id'] ?? '', $stamp, $context['id'] ?? null),
                            default => $this->numberlessReceiver->wrote($sender, Type\string()->coerce($through), $body, $message['id'] ?? null, $context['id'] ?? null, $this->at($stamp)),
                        };

                        continue;
                    }

                    if (null !== $reference) {
                        $this->invitationAnswers->accept($from, $reference, $message['id'] ?? '', $stamp);

                        continue;
                    }

                    if (SmsKeywordAction::Stop === SmsKeywordReader::read($body ?? '')?->action) {
                        $this->whatsAppConsents->stopEverywhere($from);
                    }

                    $this->inboundReceiver->whatsApp($from, $body, $message['id'] ?? null, $context['id'] ?? null);
                }
            }
        }

        return new Response(null, Response::HTTP_OK);
    }

    /** A person's number as Soirely holds it, or null when Meta left it out. */
    private static function number(mixed $sent): ?string
    {
        return \is_string($sent) && Regex\matches($sent, '/^\+?[0-9]{5,15}$/D') ? '+' . Str\trim_left($sent, '+') : null;
    }

    private function at(?int $stamp): DateTimeImmutable
    {
        $now = $this->clock->now();

        return null === $stamp || $stamp >= $now->getTimestamp() ? $now : $now->setTimestamp($stamp);
    }
}
