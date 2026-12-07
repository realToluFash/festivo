<?php

declare(strict_types=1);

namespace App\Integrations\SingleSignOn;

use App\Domain\Organisation\Interfaces\SamlSignOnInterface;
use App\Domain\Organisation\SingleSignOn\Model\ProviderAnswer;
use App\Domain\Organisation\SingleSignOn\Model\SamlOutcome;
use App\Domain\Organisation\SingleSignOn\ServiceUrls;
use App\Domain\Organisation\SingleSignOn\SignOnSandbox;
use App\Entity\Organisation;
use App\Entity\SsoProvider;
use OneLogin\Saml2\Auth;
use OneLogin\Saml2\Constants;
use OneLogin\Saml2\Response;
use OneLogin\Saml2\Settings;
use OneLogin\Saml2\Utils;
use OneLogin\Saml2\ValidationError;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use SensitiveParameter;
use Throwable;

/**
 * SP-initiated SAML 2.0 sign-on against an organisation's provider (sc-107455). Every XML and signature check is
 * onelogin/php-saml's, in strict mode; the checks it leaves optional are made required here.
 */
final readonly class SamlExchange implements SamlSignOnInterface
{
    private const string MS_EMAIL = 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress';
    private const string MS_DISPLAY_NAME = 'http://schemas.microsoft.com/identity/claims/displayname';
    private const string MS_GIVEN_NAME = 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/givenname';
    private const string MS_SURNAME = 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/surname';

    /** The check each of the library's refusals stands for, in the audit. */
    private const array CHECKS = [
        ValidationError::WRONG_INRESPONSETO => 'in_response_to',
        ValidationError::ASSERTION_TOO_EARLY => 'time',
        ValidationError::ASSERTION_EXPIRED => 'time',
        ValidationError::SESSION_EXPIRED => 'time',
        ValidationError::RESPONSE_EXPIRED => 'time',
        ValidationError::WRONG_AUDIENCE => 'audience',
        ValidationError::WRONG_DESTINATION => 'destination',
        ValidationError::EMPTY_DESTINATION => 'destination',
        ValidationError::MISSING_DESTINATION => 'destination',
        ValidationError::WRONG_SUBJECTCONFIRMATION => 'recipient',
        ValidationError::WRONG_ISSUER => 'issuer',
        ValidationError::ISSUER_MULTIPLE_IN_RESPONSE => 'issuer',
        ValidationError::ISSUER_NOT_FOUND_IN_ASSERTION => 'issuer',
        ValidationError::INVALID_XML_FORMAT => 'unreadable',
        ValidationError::WRONG_NUMBER_OF_ASSERTIONS => 'unreadable',
    ];

    public function __construct(
        private ServiceUrls $serviceUrls,
        private SignOnSandbox $signOnSandbox,
    ) {
    }

    public function signInUrl(SsoProvider $provider, #[SensitiveParameter] string $relayState): array
    {
        $auth = new Auth($this->settings($provider->getOrganisation(), $provider));
        $url = Type\non_empty_string()->coerce($auth->login($relayState, [], false, false, true));

        return [Type\non_empty_string()->coerce($this->signOnSandbox->forBrowser($url)), Type\non_empty_string()->coerce($auth->getLastRequestID())];
    }

    public function metadata(Organisation $organisation): string
    {
        return new Settings($this->settings($organisation, null), true)->getSPMetadata();
    }

    public function read(SsoProvider $provider, #[SensitiveParameter] string $encoded, string $requestId): SamlOutcome
    {
        try {
            $response = new Response(new Settings($this->settings($provider->getOrganisation(), $provider)), $encoded);
            $status = Utils::getStatus($response->document);
        } catch (Throwable) {
            return SamlOutcome::refusedBy('unreadable');
        }

        if (Constants::STATUS_SUCCESS !== $status['code']) {
            $said = Str\trim($status['msg']);

            return SamlOutcome::providerSaid('' !== $said ? $said : Str\after_last($status['code'], ':') ?? $status['code']);
        }

        // Started at the provider: there is no sign-in of Soirely's for it to answer.
        if ('' === $response->document->documentElement?->getAttribute('InResponseTo')) {
            return SamlOutcome::refusedBy('unsolicited');
        }

        if (!$this->receivedAtReplyUrl($provider, static fn (): bool => $response->isValid($requestId))) {
            $refusal = $response->getErrorException();

            return SamlOutcome::refusedBy($refusal instanceof ValidationError ? self::CHECKS[$refusal->getCode()] ?? 'signature' : 'signature');
        }

        // The library lets an assertion with no audience through; Soirely's must be named.
        if (!Iter\contains($response->getAudiences(), $this->serviceUrls->samlEntityId($provider->getOrganisation()))) {
            return SamlOutcome::refusedBy('audience');
        }

        $email = $this->address($response);

        if (null === $email) {
            return SamlOutcome::refusedBy('no_address');
        }

        return SamlOutcome::signedIn(new ProviderAnswer($email, $this->name($response)));
    }

    /** The NameID when its format says it is an address (SAML 2.0 Core §8.3.2), otherwise an email attribute. */
    private function address(Response $response): ?string
    {
        $nameId = Str\trim($response->getNameId() ?? '');

        if ('' !== $nameId && Constants::NAMEID_EMAIL_ADDRESS === $response->getNameIdFormat()) {
            return $nameId;
        }

        $attributes = $response->getAttributes();

        return self::first($attributes, 'email') ?? self::first($attributes, self::MS_EMAIL);
    }

    private function name(Response $response): string
    {
        $attributes = $response->getAttributes();
        $displayName = self::first($attributes, 'displayName') ?? self::first($attributes, self::MS_DISPLAY_NAME);

        if (null !== $displayName) {
            return $displayName;
        }

        $given = self::first($attributes, 'givenName') ?? self::first($attributes, self::MS_GIVEN_NAME) ?? '';
        $surname = self::first($attributes, 'sn') ?? self::first($attributes, 'surname') ?? self::first($attributes, self::MS_SURNAME) ?? '';

        return Str\trim($given . ' ' . $surname);
    }

    /** @param array<array-key, mixed> $attributes */
    private static function first(array $attributes, string $name): ?string
    {
        $values = $attributes[$name] ?? null;
        $value = \is_array($values) ? $values[0] ?? null : null;

        return \is_string($value) && '' !== Str\trim($value) ? Str\trim($value) : null;
    }

    /**
     * The library compares the Destination and Recipient with the address it believes it was reached at, which it
     * reads from $_SERVER; behind a proxy, and in a worker, that is not the Reply URL. It is told the Reply URL instead.
     *
     * @param callable(): bool $check
     */
    private function receivedAtReplyUrl(SsoProvider $provider, callable $check): bool
    {
        $reply = \parse_url($this->serviceUrls->samlReplyUrl($provider->getOrganisation()));
        $requestUri = $_SERVER['REQUEST_URI'] ?? null;
        $queryString = $_SERVER['QUERY_STRING'] ?? null;

        Utils::setBaseURL(Str\format('%s://%s%s', $reply['scheme'] ?? 'https', $reply['host'] ?? '', isset($reply['port']) ? ':' . $reply['port'] : ''));
        $_SERVER['REQUEST_URI'] = $reply['path'] ?? '/';
        $_SERVER['QUERY_STRING'] = '';

        try {
            return $check();
        } finally {
            Utils::setBaseURL('');
            $_SERVER['REQUEST_URI'] = $requestUri;
            $_SERVER['QUERY_STRING'] = $queryString;
        }
    }

    /** @return array<string, mixed> */
    private function settings(Organisation $organisation, ?SsoProvider $provider): array
    {
        return [
            'strict' => true,
            'debug' => false,
            'sp' => [
                'entityId' => $this->serviceUrls->samlEntityId($organisation),
                'assertionConsumerService' => ['url' => $this->serviceUrls->samlReplyUrl($organisation), 'binding' => Constants::BINDING_HTTP_POST],
                'NameIDFormat' => Constants::NAMEID_UNSPECIFIED,
            ],
            'idp' => [
                'entityId' => $provider?->getSamlEntityId() ?? '',
                'singleSignOnService' => ['url' => $provider?->getSamlSignOnUrl() ?? '', 'binding' => Constants::BINDING_HTTP_REDIRECT],
                'x509certMulti' => ['signing' => $provider?->getSamlCertificates() ?? []],
            ],
            'security' => [
                'requestedAuthnContext' => false,
                'wantNameId' => false,
                'wantXMLValidation' => true,
                'requireDestination' => true,
                'destinationStrictlyMatches' => true,
                'rejectUnsolicitedResponsesWithInResponseTo' => true,
            ],
        ];
    }
}
