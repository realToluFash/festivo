<?php

declare(strict_types=1);

namespace App\Integrations\Meta;

use App\Domain\Messaging\Channel\WhatsAppPaymentRefusal;
use App\Domain\Messaging\Interfaces\WhatsAppApprovalsInterface;
use App\Domain\Messaging\WhatsApp\Model\WhatsAppTemplateMessage;
use App\Domain\User\Exception\WhatsAppRefused;
use App\Domain\User\Interfaces\WhatsAppSenderInterface;
use App\Enum\WhatsAppCategory;
use Psl\Dict;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use RuntimeException;
use SensitiveParameter;
use Symfony\Contracts\HttpClient\HttpClientInterface;
use Throwable;

/** Meta's WhatsApp Cloud API: an authentication template with its copy-code button, the notice to guests (sc-110578), and the category each template was approved in (sc-45251). In development, the mock. */
final readonly class WhatsAppCloudSender implements WhatsAppSenderInterface, WhatsAppApprovalsInterface
{
    /** Meta's language codes for the template; Portuguese is Portugal's, as the app's is. */
    private const array LANGUAGES = ['en' => 'en', 'es' => 'es', 'fr' => 'fr', 'pt' => 'pt_PT'];

    public function __construct(
        private HttpClientInterface $http,
        private string $apiBase,
        private string $phoneNumberId,
        private string $businessAccountId,
        #[SensitiveParameter]
        private string $accessToken,
        private string $template,
        private WhatsAppPaymentRefusal $paymentRefusal,
        private int $noticeTimeout,
    ) {
    }

    public function sendCode(string $to, #[SensitiveParameter] string $code, string $locale): string
    {
        return $this->send($to, $this->template, $locale, [
            ['type' => 'body', 'parameters' => [['type' => 'text', 'text' => $code]]],
            ['type' => 'button', 'sub_type' => 'url', 'index' => '0', 'parameters' => [['type' => 'text', 'text' => $code]]],
        ], 10);
    }

    public function sendTemplate(string $to, WhatsAppTemplateMessage $message): string
    {
        return $this->send($to, $message->name, $message->language, [
            ['type' => 'body', 'parameters' => Vec\map($message->body, static fn (string $text): array => ['type' => 'text', 'text' => $text])],
            ...null === $message->button ? [] : [['type' => 'button', 'sub_type' => 'url', 'index' => '0', 'parameters' => [['type' => 'text', 'text' => $message->button]]]],
            ...Vec\map_with_key($message->quickReplies, static fn (int $index, string $payload): array => [
                'type' => 'button',
                'sub_type' => 'quick_reply',
                'index' => (string) ($index + 1),
                'parameters' => [['type' => 'payload', 'payload' => $payload]],
            ]),
        ], $this->noticeTimeout);
    }

    public function sendSessionText(string $to, string $text): string
    {
        return $this->post($to, ['type' => 'text', 'text' => ['body' => $text]], $this->noticeTimeout);
    }

    public function replyToUserId(string $phoneNumberId, string $userId, string $text): string
    {
        return $this->accepted($this->request(['recipient_type' => 'individual', 'recipient' => $userId, 'type' => 'text', 'text' => ['body' => $text]], $this->noticeTimeout, $phoneNumberId));
    }

    public function markRead(string $messageId): void
    {
        $this->request(['status' => 'read', 'message_id' => $messageId], $this->noticeTimeout);
    }

    public function approvedCategories(string $template): array
    {
        $response = $this->http->request(
            'GET',
            Str\trim_right($this->apiBase, '/') . '/' . \rawurlencode($this->businessAccountId) . '/message_templates',
            [
                'auth_bearer' => $this->accessToken,
                'query' => ['name' => $template, 'fields' => 'name,language,category,status'],
                'timeout' => $this->noticeTimeout,
                'max_duration' => $this->noticeTimeout,
            ],
        );
        $rows = Type\shape(['data' => Type\vec(Type\shape(['name' => Type\string(), 'language' => Type\string(), 'category' => Type\string(), 'status' => Type\string()], true))], true)->coerce($response->toArray())['data'];
        $locales = Dict\flip(self::LANGUAGES);
        $approved = [];

        foreach ($rows as $row) {
            $locale = $locales[$row['language']] ?? null;
            $category = WhatsAppCategory::tryFrom(Str\lowercase($row['category']));

            if ($template === $row['name'] && 'APPROVED' === $row['status'] && null !== $locale && null !== $category) {
                $approved[$locale] = $category;
            }
        }

        return $approved;
    }

    /** @param list<array<string, mixed>> $components */
    private function send(string $to, string $template, string $locale, array $components, int $timeout): string
    {
        return $this->post($to, [
            'type' => 'template',
            'template' => [
                'name' => $template,
                'language' => ['code' => self::LANGUAGES[$locale] ?? 'en'],
                'components' => $components,
            ],
        ], $timeout);
    }

    /** @param array<string, mixed> $message */
    private function post(string $to, array $message, int $timeout): string
    {
        return $this->accepted($this->request(['to' => $to, ...$message], $timeout));
    }

    private function accepted(\Symfony\Contracts\HttpClient\ResponseInterface $response): string
    {
        $body = Type\shape(['messages' => Type\vec(Type\shape(['id' => Type\string()], true))], true)->coerce($response->toArray());

        return $body['messages'][0]['id'] ?? throw new RuntimeException('WhatsApp answered with no message id.');
    }

    /** @param array<string, mixed> $message */
    private function request(array $message, int $timeout, ?string $phoneNumberId = null): \Symfony\Contracts\HttpClient\ResponseInterface
    {
        $response = $this->http->request(
            'POST',
            Str\trim_right($this->apiBase, '/') . '/' . \rawurlencode($phoneNumberId ?? $this->phoneNumberId) . '/messages',
            [
                'auth_bearer' => $this->accessToken,
                'json' => ['messaging_product' => 'whatsapp', ...$message],
                'timeout' => $timeout,
                'max_duration' => $timeout,
            ],
        );

        if ($response->getStatusCode() >= 300) {
            $this->paymentRefusal->noticeAmong(null, self::errorsIn($response->getContent(false)));

            throw new WhatsAppRefused($response->getStatusCode());
        }

        return $response;
    }

    /** @return list<array{code?: int, title?: string, message?: string, ...}> Meta's error object, or nothing when the body is not one */
    private static function errorsIn(string $body): array
    {
        $refusal = Type\shape(['error' => Type\shape([
            'code' => Type\optional(Type\int()),
            'title' => Type\optional(Type\string()),
            'message' => Type\optional(Type\string()),
        ], true)], true);

        try {
            return [$refusal->coerce(Json\decode($body))['error']];
        } catch (Throwable) {
            return [];
        }
    }
}
