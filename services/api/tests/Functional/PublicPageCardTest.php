<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Tests\ApiTestCase;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;

/** The heads the front page (sc-182343) and Pricing (sc-216911) answer a chat app with, as the web's nginx asks for them. */
final class PublicPageCardTest extends ApiTestCase
{
    private const string FRONT_PAGE = '/api/front-page/card';
    private const string PRICING = '/api/pricing/card';

    private const array COPY = [
        self::FRONT_PAGE => [
            'en' => ['The guest list that keeps up', 'Guests answer on their own page, so you don&apos;t retype their replies.'],
            'es' => ['Su lista de invitados, al día', 'Los invitados responden en su propia página y usted se ahorra volver a escribir sus respuestas.'],
            'fr' => ['La liste d’invités qui reste à jour', 'Les invités répondent sur leur propre page, ce qui vous évite de ressaisir leurs réponses.'],
            'pt' => ['A sua lista de convidados em dia', 'Os convidados respondem na sua própria página, sem que tenha de voltar a escrever as respostas.'],
        ],
        self::PRICING => [
            'en' => ['Soirely pricing', 'Choose your country to see plan prices and how VAT applies.'],
            'es' => ['Precios de Soirely', 'Elija su país para consultar los precios de los planes y saber cómo se aplica el IVA.'],
            'fr' => ['Tarifs de Soirely', 'Choisissez votre pays pour connaître le prix des forfaits et savoir comment la TVA s’applique.'],
            'pt' => ['Preços da Soirely', 'Escolha o seu país para consultar os preços dos planos e saber como se aplica o IVA.'],
        ],
    ];

    /** @return iterable<string, array{string, ?string, string}> */
    public static function languages(): iterable
    {
        foreach ([self::FRONT_PAGE, self::PRICING] as $path) {
            yield $path . ' en' => [$path, 'en', 'en'];
            yield $path . ' es' => [$path, 'es', 'es'];
            yield $path . ' fr' => [$path, 'fr', 'fr'];
            yield $path . ' pt' => [$path, 'pt', 'pt'];
            yield $path . ' pt-BR' => [$path, 'pt-BR', 'pt'];
            yield $path . ' the heavier weight' => [$path, 'fr;q=0.2,es;q=0.9', 'es'];
            yield $path . ' q=0 is never chosen' => [$path, 'de,fr;q=0,pt;q=0.5', 'pt'];
            yield $path . ' q=0 alone falls back' => [$path, 'fr;q=0', 'en'];
            yield $path . ' equal weights go by order' => [$path, 'pt;q=0.5,fr;q=0.5', 'pt'];
            yield $path . ' spaces around the weight' => [$path, 'es ; q=0.3, fr ;Q= 0.8', 'fr'];
            yield $path . ' regional French' => [$path, 'fr-CA,en;q=0.1', 'fr'];
            yield $path . ' none supported' => [$path, 'de', 'en'];
            yield $path . ' any' => [$path, '*', 'en'];
            yield $path . ' no header' => [$path, null, 'en'];
        }
    }

    #[Test]
    #[DataProvider('languages')]
    public function answersTheApprovedPairInTheAskedLanguage(string $path, ?string $acceptLanguage, string $shown): void
    {
        [$title, $description] = self::COPY[$path][$shown];

        self::assertSame(
            '<title>Soirely</title>'
            . '<meta property="og:title" content="' . $title . '">'
            . '<meta property="og:description" content="' . $description . '">'
            . '<meta property="og:image" content="https://app.soirely.test/link-cards/front-page.png">'
            . '<meta property="og:image:type" content="image/png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'
            . '<meta name="twitter:card" content="summary_large_image">',
            $this->card($path, $acceptLanguage),
        );
        self::assertSame(200, $this->client->getResponse()->getStatusCode());
        self::assertSame('no-store, private', $this->client->getResponse()->headers->get('Cache-Control'));
    }

    #[Test]
    #[TestWith([self::FRONT_PAGE])]
    #[TestWith([self::PRICING])]
    public function oneFetchNeverLendsItsLanguageToTheNext(string $path): void
    {
        $this->client->disableReboot();

        self::assertStringContainsString(self::COPY[$path]['fr'][0], $this->card($path, 'fr'));
        self::assertStringContainsString(self::COPY[$path]['es'][0], $this->card($path, 'es'));
        self::assertStringContainsString(self::COPY[$path]['fr'][0], $this->card($path, 'fr'));
        self::assertStringContainsString(self::COPY[$path]['en'][0], $this->card($path, null));
    }

    private function card(string $path, ?string $acceptLanguage): string
    {
        $this->client->request('GET', $path, server: null === $acceptLanguage ? [] : ['HTTP_ACCEPT_LANGUAGE' => $acceptLanguage]);

        return (string) $this->client->getResponse()->getContent();
    }
}
