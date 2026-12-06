<?php

declare(strict_types=1);

namespace App\Domain\Guest\Controller;

use App\Domain\Billing\Interfaces\BillingReadOnlyInterface;
use App\Domain\Guest\Import\GuestImporter;
use App\Domain\Guest\Import\GuestImportRules;
use App\Domain\Guest\Import\GuestImports;
use App\Domain\Guest\Model\ImportedRow;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\EventRepository;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** Import (sc-3781): the rows a host fixed on their device from a spreadsheet, which is never sent here. */
final readonly class GuestImportController
{
    public function __construct(
        private Security $security,
        private EventRepository $eventRepository,
        private GuestImportRules $guestImportRules,
        private GuestImporter $guestImporter,
        private BillingReadOnlyInterface $billingReadOnly,
        private GuestImports $guestImports,
    ) {
    }

    /** Every row or none, once per Idempotency-Key (sc-127254): 400 `idempotency_key_required` without one, the first answer again for a key that created its import, 422 `idempotency_key_reused` for the key with other rows, 409 while it is still in progress. Then 403 `billing_read_only`, 422 with field errors keyed by the file's row (`rows.12.email`, `rows.12.listed`), then 403 `plan_limit_reached` or `event_capacity_reached` for the import as a whole. Answers the ids of the guests created. */
    #[Route('/api/events/{eventId}/guests/import', name: 'guests_import', methods: ['POST'])]
    #[InEvent(Permission::GuestsManage)]
    public function import(Request $request, string $eventId): JsonResponse
    {
        $event = $this->eventRepository->find($eventId) ?? throw ApiException::notFound('access.not_found');
        $sent = $this->guestImports->sent($request);
        $by = $this->user();
        $done = $this->guestImports->once($event, $by, $sent, function () use ($event, $request, $by, $sent): array {
            $this->billingReadOnly->requireNewWorkOn($event);
            [$rows, $counts] = $this->read($request);

            return $this->guestImporter->import($event, $rows, $counts, $by, $sent);
        });

        return new JsonResponse($done, Response::HTTP_CREATED);
    }

    /**
     * The rows and the counts alone, so the decoded body is let go before the import starts.
     *
     * @return array{non-empty-list<ImportedRow>, array{fixed: int, skipped: int, dropped: int, kept: int}}
     */
    private function read(Request $request): array
    {
        $body = Input::body($request, Type\shape([
            'rows' => Type\vec(GuestImportRules::rowType()),
            'fixed' => Type\optional(Type\uint()),
            'skipped' => Type\optional(Type\uint()),
            'dropped' => Type\optional(Type\uint()),
            'kept' => Type\optional(Type\uint()),
        ]));

        return [
            $this->guestImportRules->rows($body['rows']),
            [
                'fixed' => $body['fixed'] ?? 0,
                'skipped' => $body['skipped'] ?? 0,
                'dropped' => $body['dropped'] ?? 0,
                'kept' => $body['kept'] ?? 0,
            ],
        ];
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
    }
}
