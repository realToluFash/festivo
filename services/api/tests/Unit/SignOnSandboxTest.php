<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Organisation\SingleSignOn\OidcDiscovery;
use App\Domain\Organisation\SingleSignOn\SignOnSandbox;
use App\Integrations\SingleSignOn\HttpProviderDocuments;
use App\Integrations\SingleSignOn\SandboxProviderDocuments;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Json;
use Psr\Log\NullLogger;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

final class SignOnSandboxTest extends TestCase
{
    private const string STACK = 'http://oidc:8080=http://localhost:8089';

    #[Test]
    public function anEmptyListLetsNothingThrough(): void
    {
        $sandbox = new SignOnSandbox('');

        self::assertFalse($sandbox->allows('http://oidc:8080/default'));
        self::assertSame('http://oidc:8080/default/authorize', $sandbox->forBrowser('http://oidc:8080/default/authorize'));
    }

    #[Test]
    public function onlyTheOriginNamedIsLetThroughAndABrowserIsSentToItsPublishedPort(): void
    {
        $sandbox = new SignOnSandbox(' ' . self::STACK . ', not a url');

        self::assertSame(
            [true, true, false, false, false],
            [
                $sandbox->allows('http://oidc:8080/default'),
                $sandbox->allows('HTTP://OIDC:8080/default/jwks'),
                $sandbox->allows('http://oidc:8081/default'),
                $sandbox->allows('https://oidc:8080/default'),
                $sandbox->allows('http://10.0.0.5/default'),
            ],
        );
        self::assertSame('http://localhost:8089/default/authorize?x=1', $sandbox->forBrowser('http://oidc:8080/default/authorize?x=1'));
        self::assertSame('https://idp.example/authorize', $sandbox->forBrowser('https://idp.example/authorize'));
    }

    #[Test]
    public function anIssuerOnAPrivateAddressIsReadOnlyWhenTheListNamesIt(): void
    {
        $http = new MockHttpClient(static fn (string $method, string $url): MockResponse => new MockResponse(Json\encode([
            'issuer' => 'http://10.0.0.5/default',
            'authorization_endpoint' => 'http://10.0.0.5/default/authorize',
            'token_endpoint' => 'http://10.0.0.5/default/token',
            'jwks_uri' => 'http://10.0.0.5/default/jwks',
        ])));
        $discovery = static function (string $list) use ($http): OidcDiscovery {
            $sandbox = new SignOnSandbox($list);

            return new OidcDiscovery(new SandboxProviderDocuments(
                new HttpProviderDocuments($http, new NullLogger()),
                new HttpProviderDocuments($http, new NullLogger(), false),
                $sandbox,
            ), $sandbox);
        };

        self::assertNull($discovery(self::STACK)->discover('http://10.0.0.5/default'), 'a private address the list does not name');
        self::assertSame('http://10.0.0.5/default/token', $discovery('http://10.0.0.5')->discover('http://10.0.0.5/default')?->tokenEndpoint);
    }
}
