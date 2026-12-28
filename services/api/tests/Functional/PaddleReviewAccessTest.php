<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Enum\ErrorCode;
use App\Http\Access\PaddleReviewAccess;
use App\Http\Access\SignupAvailability;
use App\Http\Exception\ApiException;
use App\Tests\ApiTestCase;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\Routing\RouterInterface;

/** sc-202137: what stays reachable while public sign-up is closed, and the checkout switch that is separate from it. */
final class PaddleReviewAccessTest extends ApiTestCase
{
    #[Test]
    public function previewKeepsEveryProviderWebhookAndOptOutOpen(): void
    {
        $gate = $this->gate(preview: true, checkout: false);
        $refused = [];
        $checked = 0;

        foreach (self::service(RouterInterface::class)->getRouteCollection() as $name => $route) {
            if (!Str\starts_with($route->getPath(), '/api/webhooks/') && !Str\starts_with($route->getPath(), '/api/unsubscribe/') && '/api/your-messages' !== $route->getPath()) {
                continue;
            }

            ++$checked;

            if ($this->refuses($gate, $name, true)) {
                $refused[] = $name;
            }
        }

        self::assertSame(15, $checked);
        self::assertSame([], $refused);
        self::assertTrue($this->refuses($gate, 'guest_links_page', true));
    }

    #[Test]
    #[TestWith(['front_page_card'])]
    #[TestWith(['pricing_card'])]
    public function previewKeepsThePublicPagesLinkCardsOpen(string $route): void
    {
        self::assertNotNull(self::service(RouterInterface::class)->getRouteCollection()->get($route));
        self::assertFalse($this->refuses($this->gate(preview: true, checkout: false), $route, true));
    }

    #[Test]
    #[DataProvider('checkouts')]
    public function theCheckoutSwitchClosesPaymentWhileSignUpIsOpen(string $route): void
    {
        self::assertNotNull(self::service(RouterInterface::class)->getRouteCollection()->get($route));
        self::assertTrue($this->refuses($this->gate(preview: false, checkout: false), $route, false));
        self::assertFalse($this->refuses($this->gate(preview: false, checkout: true), $route, false));
    }

    /** @return iterable<string, array{string}> */
    public static function checkouts(): iterable
    {
        foreach (['orgs_billing_checkout', 'orgs_billing_credit_packs_checkout', 'orgs_billing_invoice_pay', 'orgs_billing_payment_method'] as $route) {
            yield $route => [$route];
        }
    }

    #[Test]
    #[DataProvider('joinLinks')]
    public function aSignedOutJoinLinkSaysSignUpIsClosed(string $path): void
    {
        self::getContainer()->set(SignupAvailability::class, new SignupAvailability(true));

        $this->client->request('POST', $path, server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['token' => Str\repeat('ab', 32)]));

        self::assertResponseStatusCodeSame(403);
        self::assertSame(ErrorCode::SignupClosed->type(), Json\typed((string) $this->client->getResponse()->getContent(), Type\shape(['type' => Type\string()], true))['type']);
    }

    /** @return iterable<string, array{string}> */
    public static function joinLinks(): iterable
    {
        yield 'invitation' => ['/api/invitations/link'];
        yield 'request link' => ['/api/request-links/link'];
    }

    private function gate(bool $preview, bool $checkout): PaddleReviewAccess
    {
        return new PaddleReviewAccess(new SignupAvailability($preview), self::service(Security::class), '', $checkout);
    }

    private function refuses(PaddleReviewAccess $gate, string $route, bool $public): bool
    {
        try {
            $gate->requireRoute($route, $public);
        } catch (ApiException $refusal) {
            self::assertSame(ErrorCode::NotFound, $refusal->errorCode);

            return true;
        }

        return false;
    }
}
