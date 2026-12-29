<?php

declare(strict_types=1);

namespace App\Tests\Double\Messaging;

use App\Domain\Messaging\Mail\OrganisationMailTenants;
use App\Integrations\Ses\SesTransportFactory;
use Psl\Encoding\Base64;
use Psl\Json;
use Psl\Type;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Mailer\Envelope;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mailer\Transport\Dsn;
use Symfony\Component\Mailer\Transport\TransportInterface;
use Symfony\Component\Mime\RawMessage;

/** Production's transport on SES's own answers, given in turn, then an acceptance for every send after them. */
final class SesMailer implements MailerInterface
{
    public const string DSN = 'ses+api://AKIAEXAMPLE:secret@default';

    /** @var list<array{url: string, set: ?string, tenant: ?string, tags: array<string, string>, to: list<string>, raw: string}> */
    public array $sent = [];

    private readonly TransportInterface $transport;

    /** @param list<MockResponse> $answers */
    public function __construct(OrganisationMailTenants $tenants, private array $answers = [])
    {
        $client = new MockHttpClient(function (string $method, string $url, array $options): MockResponse {
            $this->sent[] = self::read($url, Type\string()->coerce($options['body']));

            return \array_shift($this->answers) ?? new MockResponse('{"MessageId":"0102018f-example-000000"}');
        });
        $this->transport = new SesTransportFactory($tenants, null, $client)->create(Dsn::fromString(self::DSN));
    }

    public function send(RawMessage $message, ?Envelope $envelope = null): void
    {
        $this->transport->send($message, $envelope);
    }

    public static function refused(string $code, int $status = 400): MockResponse
    {
        return new MockResponse(Json\encode(['message' => 'No: ada@example.test.']), ['http_code' => $status, 'response_headers' => ['x-amzn-errortype' => $code]]);
    }

    public static function timedOut(): MockResponse
    {
        return new MockResponse('', ['error' => 'Idle timeout reached for ada@example.test']);
    }

    /** @return array{url: string, set: ?string, tenant: ?string, tags: array<string, string>, to: list<string>, raw: string} */
    private static function read(string $url, string $body): array
    {
        $request = Type\shape([
            'ConfigurationSetName' => Type\optional(Type\string()),
            'TenantName' => Type\optional(Type\string()),
            'EmailTags' => Type\optional(Type\vec(Type\shape(['Name' => Type\string(), 'Value' => Type\string()]))),
            'Destination' => Type\shape(['ToAddresses' => Type\vec(Type\string())]),
            'Content' => Type\shape(['Raw' => Type\shape(['Data' => Type\string()])]),
        ])->coerce(Json\decode($body));
        $tags = [];

        foreach ($request['EmailTags'] ?? [] as $tag) {
            $tags[$tag['Name']] = $tag['Value'];
        }

        return [
            'url' => $url,
            'set' => $request['ConfigurationSetName'] ?? null,
            'tenant' => $request['TenantName'] ?? null,
            'tags' => $tags,
            'to' => $request['Destination']['ToAddresses'],
            'raw' => Base64\decode($request['Content']['Raw']['Data']),
        ];
    }
}
