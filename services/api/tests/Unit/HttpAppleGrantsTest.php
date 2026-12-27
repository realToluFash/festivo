<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\User\Exception\AppleGrantNotRevoked;
use App\Http\Exception\ApiException;
use App\Integrations\OpenIdConnect\AppleClientSecret;
use App\Integrations\OpenIdConnect\HttpAppleGrants;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Type;
use Psr\Log\NullLogger;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\HttpClient\Exception\TransportException;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

final class HttpAppleGrantsTest extends TestCase
{
    private const string ANSWER = '{"access_token":"a","id_token":"apple.id.token","refresh_token":"r.1"}';

    /** @var list<array{url: string, fields: array<string, string>}> */
    private array $sent = [];

    #[Test]
    public function theBrowsersCodeIsRedeemedAsTheWebClientWithItsVerifierAndReturnAddress(): void
    {
        $grant = $this->grants(new MockResponse(self::ANSWER))->redeem('code-1', 'verifier-1', 'https://soirely.test/oauth/apple');

        self::assertSame(['apple.id.token', 'r.1', 'soirely-web.test'], [$grant->idToken, $grant->refreshToken, $grant->clientId]);
        self::assertSame('https://apple.test/token', $this->sent[0]['url']);
        self::assertSame(['authorization_code', 'code-1', 'soirely-web.test', 'verifier-1', 'https://soirely.test/oauth/apple'], [
            $this->sent[0]['fields']['grant_type'],
            $this->sent[0]['fields']['code'],
            $this->sent[0]['fields']['client_id'],
            $this->sent[0]['fields']['code_verifier'],
            $this->sent[0]['fields']['redirect_uri'],
        ]);
    }

    /** Apple refuses a redirect address the native sheet never had. */
    #[Test]
    public function theNativeSheetsCodeIsRedeemedAsTheAppWithNeither(): void
    {
        $grant = $this->grants(new MockResponse(self::ANSWER))->redeem('code-2');

        self::assertSame('com.soirely.app', $grant->clientId);
        self::assertSame('com.soirely.app', $this->sent[0]['fields']['client_id']);
        self::assertArrayNotHasKey('redirect_uri', $this->sent[0]['fields']);
        self::assertArrayNotHasKey('code_verifier', $this->sent[0]['fields']);
    }

    #[Test]
    public function anAnswerWithNothingToRevokeIsRefused(): void
    {
        $this->expectException(ApiException::class);

        $this->grants(new MockResponse('{"id_token":"apple.id.token"}'))->redeem('code-3');
    }

    #[Test]
    public function aRefreshTokenIsRevokedForTheClientItWasIssuedTo(): void
    {
        $this->grants(new MockResponse(''))->revoke('r.1', 'com.soirely.app');

        self::assertSame('https://apple.test/revoke', $this->sent[0]['url']);
        self::assertSame(['com.soirely.app', 'r.1', 'refresh_token'], [$this->sent[0]['fields']['client_id'], $this->sent[0]['fields']['token'], $this->sent[0]['fields']['token_type_hint']]);
    }

    #[Test]
    public function anythingButAppleSayingSoIsNotRevoked(): void
    {
        foreach ([new MockResponse('', ['http_code' => 503]), new MockResponse('{"error":"invalid_client"}', ['http_code' => 400]), new TransportException('timed out')] as $answer) {
            try {
                $this->grants($answer)->revoke('r.1', 'com.soirely.app');
                self::fail('taken as revoked');
            } catch (AppleGrantNotRevoked $refused) {
                self::assertStringNotContainsString('r.1', $refused->getMessage());
            }
        }
    }

    private function grants(MockResponse|TransportException $answer): HttpAppleGrants
    {
        $http = new MockHttpClient(function (string $method, string $url, array $options) use ($answer): MockResponse {
            \parse_str(Type\string()->coerce($options['body'] ?? ''), $fields);
            $this->sent[] = ['url' => $url, 'fields' => Type\dict(Type\string(), Type\string())->coerce($fields)];

            return $answer instanceof TransportException ? throw $answer : $answer;
        });
        $key = \openssl_pkey_new(['private_key_type' => \OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1']);
        self::assertNotFalse($key);
        \openssl_pkey_export($key, $private);

        return new HttpAppleGrants(
            $http,
            new AppleClientSecret(Type\non_empty_string()->coerce($private), 'KEY123', 'TEAM123', 'soirely-web.test', new MockClock('2027-01-17 12:00:00'), new NullLogger()),
            'https://apple.test/token',
            'https://apple.test/revoke',
            'soirely-web.test',
            'com.soirely.app',
        );
    }
}
