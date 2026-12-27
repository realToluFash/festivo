<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Tests\ApiTestCase;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;

/** The head the front page answers a chat app with (sc-182343), as the web's nginx asks for it. */
final class FrontPageCardTest extends ApiTestCase
{
    private const array COPY = [
        'en' => ['The guest list that keeps up', 'Guests answer on their own page, so you don&apos;t retype their replies.'],
        'es' => ['Su lista de invitados, al día', 'Los invitados responden en su propia página y usted se ahorra volver a escribir sus respuestas.'],
        'fr' => ['La liste d’invités qui reste à jour', 'Les invités répondent sur leur propre page, ce qui vous évite de ressaisir leurs réponses.'],
        'pt' => ['A sua lista de convidados em dia', 'Os convidados respondem na sua própria página, sem que tenha de voltar a escrever as respostas.'],
    ];

    /** @return iterable<string, array{?string, string}> */
    public static function languages(): iterable
    {
        yield 'en' => ['en', 'en'];
        yield 'es' => ['es', 'es'];
        yield 'fr' => ['fr', 'fr'];
        yield 'pt' => ['pt', 'pt'];
        yield 'pt-BR' => ['pt-BR', 'pt'];
        yield 'the heavier weight' => ['fr;q=0.2,es;q=0.9', 'es'];
        yield 'q=0 is never chosen' => ['de,fr;q=0,pt;q=0.5', 'pt'];
        yield 'q=0 alone falls back' => ['fr;q=0', 'en'];
        yield 'equal weights go by order' => ['pt;q=0.5,fr;q=0.5', 'pt'];
        yield 'spaces around the weight' => ['es ; q=0.3, fr ;Q= 0.8', 'fr'];
        yield 'regional French' => ['fr-CA,en;q=0.1', 'fr'];
        yield 'none supported' => ['de', 'en'];
        yield 'any' => ['*', 'en'];
        yield 'no header' => [null, 'en'];
    }

    #[Test]
    #[DataProvider('languages')]
    public function answersTheApprovedPairInTheAskedLanguage(?string $acceptLanguage, string $shown): void
    {
        [$title, $description] = self::COPY[$shown];

        self::assertSame(
            '<title>Soirely</title>'
            . '<meta property="og:title" content="' . $title . '">'
            . '<meta property="og:description" content="' . $description . '">'
            . '<meta property="og:image" content="https://app.soirely.test/link-cards/front-page.png">'
            . '<meta property="og:image:type" content="image/png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'
            . '<meta name="twitter:card" content="summary_large_image">',
            $this->card($acceptLanguage),
        );
        self::assertSame(200, $this->client->getResponse()->getStatusCode());
        self::assertSame('no-store, private', $this->client->getResponse()->headers->get('Cache-Control'));
    }

    #[Test]
    public function oneFetchNeverLendsItsLanguageToTheNext(): void
    {
        $this->client->disableReboot();

        self::assertStringContainsString(self::COPY['fr'][0], $this->card('fr'));
        self::assertStringContainsString(self::COPY['es'][0], $this->card('es'));
        self::assertStringContainsString(self::COPY['fr'][0], $this->card('fr'));
        self::assertStringContainsString(self::COPY['en'][0], $this->card(null));
    }

    private function card(?string $acceptLanguage): string
    {
        $this->client->request('GET', '/api/front-page/card', server: null === $acceptLanguage ? [] : ['HTTP_ACCEPT_LANGUAGE' => $acceptLanguage]);

        return (string) $this->client->getResponse()->getContent();
    }
}
