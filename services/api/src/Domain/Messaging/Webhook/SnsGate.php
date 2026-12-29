<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Webhook;

use App\Domain\Messaging\Exception\MailProviderUnavailable;
use App\Domain\Messaging\Interfaces\SnsEndpointInterface;
use App\Domain\Messaging\Model\SnsMessage;
use Psl\Encoding\Base64;
use Psl\Encoding\Exception\ExceptionInterface as NotBase64;
use Psl\Json;
use Psl\Regex;
use Psl\Type;

/** Admits what Amazon SNS signed for one topic, and nothing for a topic left unset. The signature is AWS's, so Soirely keeps no secret for it. */
final readonly class SnsGate
{
    private const string NOTIFICATION = 'Notification';

    private const string SUBSCRIPTION = 'SubscriptionConfirmation';

    private const array SIGNED_FIELDS = [
        self::NOTIFICATION => ['Message', 'MessageId', 'Subject', 'Timestamp', 'TopicArn', 'Type'],
        self::SUBSCRIPTION => ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type'],
        'UnsubscribeConfirmation' => ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type'],
    ];

    public function __construct(
        private SnsEndpointInterface $snsEndpoint,
    ) {
    }

    /**
     * @return ?SnsMessage null for anything SNS did not sign for the topic
     *
     * @throws MailProviderUnavailable when the signature cannot be checked now, so SNS should try again
     */
    public function admit(string $content, string $topicArn): ?SnsMessage
    {
        try {
            $sent = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($content));
            $fields = Type\shape([
                'Type' => Type\string(),
                'TopicArn' => Type\string(),
                'Message' => Type\string(),
                'SignatureVersion' => Type\string(),
                'Signature' => Type\string(),
                'SigningCertURL' => Type\string(),
                'SubscribeURL' => Type\optional(Type\string()),
            ], true)->coerce($sent);
            $signature = Base64\decode($fields['Signature']);
        } catch (Json\Exception\DecodeException|Type\Exception\CoercionException|NotBase64) {
            return null;
        }

        $names = self::SIGNED_FIELDS[$fields['Type']] ?? null;
        $region = Regex\first_match($topicArn, '/^arn:aws:sns:([a-z0-9-]+):\d{12}:[A-Za-z0-9_-]+$/D')[1] ?? null;

        // SHA-1 signs version 1 (RFC 6194 advises against it), so the topic is set to version 2.
        if (null === $names || null === $region || $topicArn !== $fields['TopicArn'] || '2' !== $fields['SignatureVersion'] || !self::isSigningCertificate($fields['SigningCertURL'], $region)) {
            return null;
        }

        $signed = '';

        foreach ($names as $name) {
            $value = $sent[$name] ?? null;

            if (\is_string($value)) {
                $signed .= $name . "\n" . $value . "\n";
            }
        }

        $key = \openssl_pkey_get_public($this->snsEndpoint->certificate($fields['SigningCertURL']));

        if (false === $key || 1 !== \openssl_verify($signed, $signature, $key, \OPENSSL_ALGO_SHA256)) {
            return null;
        }

        return new SnsMessage(self::NOTIFICATION === $fields['Type'] ? $fields['Message'] : '', self::SUBSCRIPTION === $fields['Type'] ? self::subscribeUrl($fields['SubscribeURL'] ?? '', $region) : null);
    }

    private static function isSigningCertificate(string $url, string $region): bool
    {
        return Regex\matches($url, '#^https://sns\.' . $region . '\.amazonaws\.com/SimpleNotificationService-[0-9a-f]+\.pem$#D');
    }

    private static function subscribeUrl(string $url, string $region): ?string
    {
        return Regex\matches($url, '#^https://sns\.' . $region . '\.amazonaws\.com/\?#') ? $url : null;
    }
}
