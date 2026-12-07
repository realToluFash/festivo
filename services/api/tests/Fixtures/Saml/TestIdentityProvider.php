<?php

declare(strict_types=1);

namespace App\Tests\Fixtures\Saml;

use DateTimeImmutable;
use DateTimeZone;
use DOMDocument;
use DOMElement;
use OpenSSLCertificateSigningRequest;
use Psl\Iter;
use Psl\SecureRandom;
use Psl\Str;
use Psl\Type;
use RobRichards\XMLSecLibs\XMLSecurityDSig;
use RobRichards\XMLSecLibs\XMLSecurityKey;
use RuntimeException;
use Symfony\Component\Clock\Clock;

/** An identity provider of the tests' own (sc-107455): its metadata, and SAML responses signed with its key or left unsigned. */
final class TestIdentityProvider
{
    public const string ENTITY_ID = 'http://www.okta.com/exk1a2b3c4';
    public const string SIGN_ON_URL = 'https://ire-events.okta.com/app/exk1a2b3c4/sso/saml';

    private const string ASSERTION = 'urn:oasis:names:tc:SAML:2.0:assertion';
    private const string PROTOCOL = 'urn:oasis:names:tc:SAML:2.0:protocol';

    /** @var array<string, self> */
    private static array $made = [];

    private function __construct(
        private readonly string $privateKey,
        private readonly string $certificate,
    ) {
    }

    /** One key pair per name for the whole run: making one is slow. */
    public static function named(string $name): self
    {
        if (!isset(self::$made[$name])) {
            $key = \openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => \OPENSSL_KEYTYPE_RSA]) ?: throw new RuntimeException('no key');
            $request = \openssl_csr_new(['commonName' => $name], $key, ['digest_alg' => 'sha256']);
            $certificate = \openssl_csr_sign(Type\instance_of(OpenSSLCertificateSigningRequest::class)->coerce($request), null, $key, 30, ['digest_alg' => 'sha256']) ?: throw new RuntimeException('no certificate');
            \openssl_pkey_export($key, $privateKey);
            \openssl_x509_export($certificate, $certificatePem);
            self::$made[$name] = new self(Type\string()->coerce($privateKey), Type\string()->coerce($certificatePem));
        }

        return self::$made[$name];
    }

    public function metadata(): string
    {
        $certificate = $this->certificateBody();
        $entityId = self::ENTITY_ID;
        $signOnUrl = self::SIGN_ON_URL;

        return <<<XML
            <?xml version="1.0" encoding="UTF-8"?>
            <md:EntityDescriptor xmlns:md="urn:oasis:names:tc:SAML:2.0:metadata" entityID="{$entityId}">
              <md:IDPSSODescriptor protocolSupportEnumeration="urn:oasis:names:tc:SAML:2.0:protocol">
                <md:KeyDescriptor use="signing">
                  <ds:KeyInfo xmlns:ds="http://www.w3.org/2000/09/xmldsig#"><ds:X509Data><ds:X509Certificate>{$certificate}</ds:X509Certificate></ds:X509Data></ds:KeyInfo>
                </md:KeyDescriptor>
                <md:SingleSignOnService Binding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect" Location="{$signOnUrl}"/>
              </md:IDPSSODescriptor>
            </md:EntityDescriptor>
            XML;
    }

    /**
     * A response that passes every check; each key of $over changes one thing.
     *
     * @param array{
     *     inResponseTo?: ?string, destination?: string, recipient?: string, audience?: ?string,
     *     notBefore?: DateTimeImmutable, notOnOrAfter?: DateTimeImmutable,
     *     nameId?: string, nameIdFormat?: string, attributes?: array<string, string>,
     *     signedBy?: ?self, wrapped?: bool,
     * } $over
     */
    public function response(string $replyUrl, string $audience, array $over = []): string
    {
        $now = new Clock()->now();
        $inResponseTo = Iter\contains_key($over, 'inResponseTo') ? $over['inResponseTo'] : null;
        $signedBy = Iter\contains_key($over, 'signedBy') ? $over['signedBy'] : $this;
        $assertion = $this->assertion([
            'inResponseTo' => $inResponseTo,
            'recipient' => $over['recipient'] ?? $replyUrl,
            'audience' => Iter\contains_key($over, 'audience') ? $over['audience'] : $audience,
            'notBefore' => $over['notBefore'] ?? $now->modify('-1 minute'),
            'notOnOrAfter' => $over['notOnOrAfter'] ?? $now->modify('+5 minutes'),
            'nameId' => $over['nameId'] ?? 'tunde@ire.events',
            'nameIdFormat' => $over['nameIdFormat'] ?? 'urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress',
            'attributes' => $over['attributes'] ?? ['displayName' => 'Tunde Bakare'],
        ], $signedBy);

        if ($over['wrapped'] ?? false) {
            // The signed assertion is tucked away and an unsigned one, saying somebody else, is put where it is read.
            $unsigned = $this->assertion(['inResponseTo' => $inResponseTo, 'recipient' => $replyUrl, 'audience' => $audience, 'notBefore' => $now->modify('-1 minute'), 'notOnOrAfter' => $now->modify('+5 minutes'), 'nameId' => 'ada@ire.events', 'nameIdFormat' => 'urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress', 'attributes' => []], null);
            $assertion = '<samlp:Extensions>' . $assertion . '</samlp:Extensions>' . $this->success() . $unsigned;
        } else {
            $assertion = $this->success() . $assertion;
        }

        return \base64_encode($this->envelope($over['destination'] ?? $replyUrl, $inResponseTo, $assertion));
    }

    /** The provider refusing, with its own words. */
    public function refusal(string $replyUrl, ?string $inResponseTo, string $message): string
    {
        $status = '<samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Responder"><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:RequestDenied"/></samlp:StatusCode><samlp:StatusMessage>' . \htmlspecialchars($message, \ENT_XML1) . '</samlp:StatusMessage></samlp:Status>';

        return \base64_encode($this->envelope($replyUrl, $inResponseTo, $status));
    }

    public function certificateBody(): string
    {
        return Str\replace_every($this->certificate, ['-----BEGIN CERTIFICATE-----' => '', '-----END CERTIFICATE-----' => '', "\n" => '', "\r" => '']);
    }

    private function success(): string
    {
        return '<samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>';
    }

    private function envelope(string $destination, ?string $inResponseTo, string $body): string
    {
        $id = self::id();
        $instant = self::instant(new Clock()->now());
        $answering = null === $inResponseTo ? '' : Str\format(' InResponseTo="%s"', $inResponseTo);

        return Str\format(
            '<samlp:Response xmlns:samlp="%s" xmlns:saml="%s" ID="%s" Version="2.0" IssueInstant="%s" Destination="%s"%s><saml:Issuer>%s</saml:Issuer>%s</samlp:Response>',
            self::PROTOCOL,
            self::ASSERTION,
            $id,
            $instant,
            \htmlspecialchars($destination, \ENT_XML1),
            $answering,
            self::ENTITY_ID,
            $body,
        );
    }

    /** @param array{inResponseTo: ?string, recipient: string, audience: ?string, notBefore: DateTimeImmutable, notOnOrAfter: DateTimeImmutable, nameId: string, nameIdFormat: string, attributes: array<string, string>} $with */
    private function assertion(array $with, ?self $signedBy): string
    {
        $answering = null === $with['inResponseTo'] ? '' : Str\format(' InResponseTo="%s"', $with['inResponseTo']);
        $audience = null === $with['audience'] ? '' : Str\format('<saml:AudienceRestriction><saml:Audience>%s</saml:Audience></saml:AudienceRestriction>', \htmlspecialchars($with['audience'], \ENT_XML1));
        $attributes = '';

        foreach ($with['attributes'] as $name => $value) {
            $attributes .= Str\format('<saml:Attribute Name="%s"><saml:AttributeValue>%s</saml:AttributeValue></saml:Attribute>', \htmlspecialchars($name, \ENT_XML1), \htmlspecialchars($value, \ENT_XML1));
        }

        $xml = Str\format(
            '<saml:Assertion xmlns:saml="%s" ID="%s" Version="2.0" IssueInstant="%s"><saml:Issuer>%s</saml:Issuer>'
            . '<saml:Subject><saml:NameID Format="%s">%s</saml:NameID><saml:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer"><saml:SubjectConfirmationData%s NotOnOrAfter="%s" Recipient="%s"/></saml:SubjectConfirmation></saml:Subject>'
            . '<saml:Conditions NotBefore="%s" NotOnOrAfter="%s">%s</saml:Conditions>'
            . '<saml:AuthnStatement AuthnInstant="%s" SessionIndex="%s"><saml:AuthnContext><saml:AuthnContextClassRef>urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport</saml:AuthnContextClassRef></saml:AuthnContext></saml:AuthnStatement>'
            . '%s</saml:Assertion>',
            self::ASSERTION,
            self::id(),
            self::instant(new Clock()->now()),
            self::ENTITY_ID,
            $with['nameIdFormat'],
            \htmlspecialchars($with['nameId'], \ENT_XML1),
            $answering,
            self::instant($with['notOnOrAfter']),
            \htmlspecialchars($with['recipient'], \ENT_XML1),
            self::instant($with['notBefore']),
            self::instant($with['notOnOrAfter']),
            $audience,
            self::instant(new Clock()->now()),
            self::id(),
            '' === $attributes ? '' : '<saml:AttributeStatement>' . $attributes . '</saml:AttributeStatement>',
        );

        return null === $signedBy ? $xml : $signedBy->sign($xml);
    }

    /** Enveloped, exclusive C14N, RSA-SHA256, placed after the Issuer as the schema has it. */
    private function sign(string $xml): string
    {
        $document = new DOMDocument();
        $document->loadXML($xml);
        $root = Type\instance_of(DOMElement::class)->coerce($document->documentElement);
        $key = new XMLSecurityKey(XMLSecurityKey::RSA_SHA256, ['type' => 'private']);
        $key->loadKey($this->privateKey);
        $signature = new XMLSecurityDSig();
        $signature->setCanonicalMethod(XMLSecurityDSig::EXC_C14N);
        $signature->addReference($root, XMLSecurityDSig::SHA256, ['http://www.w3.org/2000/09/xmldsig#enveloped-signature', XMLSecurityDSig::EXC_C14N], ['id_name' => 'ID', 'overwrite' => false]);
        $signature->sign($key);
        $signature->add509Cert($this->certificate);
        $signature->insertSignature($root, $root->firstChild?->nextSibling);

        return Type\string()->coerce($document->saveXML($root));
    }

    private static function id(): string
    {
        return '_' . \bin2hex(SecureRandom\bytes(16));
    }

    private static function instant(DateTimeImmutable $at): string
    {
        return $at->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z');
    }
}
