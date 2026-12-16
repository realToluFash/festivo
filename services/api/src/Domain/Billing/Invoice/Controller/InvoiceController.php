<?php

declare(strict_types=1);

namespace App\Domain\Billing\Invoice\Controller;

use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Entity\BillingAccount;
use App\Entity\Invoice;
use App\Enum\ErrorCode;
use App\Enum\InvoiceStatus;
use App\Enum\Permission;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\InvoiceRepository;
use App\Repository\SubscriptionRepository;
use Psl\Iter;
use Psl\Math;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;
use Throwable;

/** Tax and invoices' list (sc-3940): the provider's invoices as its webhooks last described them, its PDF for billing.read, and Pay now for billing.manage. */
final readonly class InvoiceController
{
    public const int PAGE = 20;

    public function __construct(
        private SubscriptionRepository $subscriptionRepository,
        private InvoiceRepository $invoiceRepository,
        private PaymentProviderInterface $paymentProvider,
    ) {
    }

    #[Route('/api/orgs/{organisationId}/billing/invoices', name: 'orgs_billing_invoices', methods: ['GET'])]
    #[InOrganisation(Permission::BillingRead)]
    public function list(Request $request, string $organisationId): JsonResponse
    {
        $query = Input::query($request, Type\shape([
            'filter' => Type\optional(Type\union(Type\literal_scalar('all'), Type\literal_scalar('open'), Type\literal_scalar('paid'))),
            'offset' => Type\optional(Type\uint()),
            'limit' => Type\optional(Type\uint()),
        ]));
        $account = $this->account($organisationId);
        $statuses = match ($query['filter'] ?? 'all') {
            'open' => [InvoiceStatus::Due, InvoiceStatus::Failed],
            'paid' => [InvoiceStatus::Paid],
            default => [],
        };
        $limit = Math\clamp($query['limit'] ?? self::PAGE, 1, 200);
        // One more than asked says whether there is more, without counting them.
        $found = $this->invoiceRepository->findPageOf($account, $statuses, $query['offset'] ?? 0, $limit + 1);
        // Three lines reading Enterprise can't be told apart once the account pays for several organisations (sc-3944).
        $named = $this->invoiceRepository->countOrganisationsOn($account) > 1;

        return new JsonResponse([
            'invoices' => Vec\map(Vec\take($found, $limit), static fn (Invoice $invoice): array => [
                'id' => $invoice->getId()->toRfc4122(),
                'number' => $invoice->getNumber(),
                'issuedAt' => $invoice->getIssuedAt()->format(\DATE_ATOM),
                'whatFor' => self::whatFor($invoice),
                'organisation' => $named && null !== $invoice->getPlan() ? $invoice->getOrganisation()?->getName() : null,
                'total' => ['amount' => $invoice->getTotal(), 'currency' => $invoice->getCurrency()],
                'status' => $invoice->getStatus()?->value,
            ]),
            'more' => Iter\count($found) > $limit,
            // No invoice at all reads differently from a filter that matches none.
            'any' => [] !== $found || [] !== $this->invoiceRepository->findPageOf($account, [], 0, 1),
        ]);
    }

    #[Route('/api/orgs/{organisationId}/billing/invoices/{invoiceId}/pdf', name: 'orgs_billing_invoice_pdf', methods: ['GET'])]
    #[InOrganisation(Permission::BillingRead)]
    public function pdf(string $organisationId, string $invoiceId): JsonResponse
    {
        $invoice = $this->invoice($organisationId, $invoiceId);

        try {
            $url = $this->paymentProvider->invoicePdf($invoice->getProviderRef());
        } catch (Throwable $exception) {
            throw new ApiException(ErrorCode::ServiceUnavailable, previous: $exception);
        }

        return new JsonResponse(['url' => $url]);
    }

    /** The provider's hosted payment opens on the invoice's own transaction (sc-3933), so nothing is charged here. */
    #[Route('/api/orgs/{organisationId}/billing/invoices/{invoiceId}/pay', name: 'orgs_billing_invoice_pay', methods: ['POST'])]
    #[InOrganisation(Permission::BillingManage)]
    public function pay(string $organisationId, string $invoiceId): JsonResponse
    {
        $invoice = $this->invoice($organisationId, $invoiceId);

        // A contract's invoice is paid by bank transfer, as its PDF says (sc-613).
        if ($invoice->isContract() || (InvoiceStatus::Due !== $invoice->getStatus() && InvoiceStatus::Failed !== $invoice->getStatus())) {
            throw new ApiException(ErrorCode::Conflict, 'billing.invoice_not_payable');
        }

        return new JsonResponse(['checkout' => ['transactionId' => $invoice->getProviderRef()]]);
    }

    /** @return array<string, mixed> */
    private static function whatFor(Invoice $invoice): array
    {
        $plan = $invoice->getPlan();
        $credits = $invoice->getCredits();

        return match (true) {
            $invoice->isContract() => ['kind' => 'contract'],
            null !== $plan => ['kind' => 'plan', 'plan' => $plan->value, 'interval' => $invoice->getBillingInterval()?->value],
            null !== $credits => ['kind' => 'credits', 'count' => $credits],
            default => ['kind' => 'item', 'name' => $invoice->getItemName() ?? ''],
        };
    }

    private function account(string $organisationId): BillingAccount
    {
        return $this->subscriptionRepository->findCurrentOf(Uuid::fromString($organisationId))->getBillingAccount();
    }

    private function invoice(string $organisationId, string $invoiceId): Invoice
    {
        $invoice = Uuid::isValid($invoiceId) ? $this->invoiceRepository->findOneOf($this->account($organisationId), Uuid::fromString($invoiceId)) : null;

        if (null === $invoice) {
            throw ApiException::notFound('access.not_found');
        }

        return $invoice;
    }
}
