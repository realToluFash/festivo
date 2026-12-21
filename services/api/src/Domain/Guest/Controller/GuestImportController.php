<?php

declare(strict_types=1);

namespace App\Domain\Guest\Controller;

use App\Domain\Billing\Interfaces\BillingReadOnlyInterface;
use App\Domain\Guest\Import\GuestImporter;
use App\Domain\Guest\Import\GuestImportRules;
use App\Domain\Guest\Import\GuestImportRuns;
use App\Domain\Guest\Import\GuestImports;
use App\Domain\Guest\Model\ImportedRow;
use App\Entity\Event;
use App\Entity\GuestImport;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\GuestSource;
use App\Enum\Permission;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use App\Http\Exception\ShapeRefusal;
use App\Http\Input;
use App\Repository\EventRepository;
use Psl\Str;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** Import (sc-3781): the rows a host fixed on their device from a spreadsheet, which is never sent here; and Imports so far, each run reversible as a whole (sc-3783). */
final readonly class GuestImportController
{
    public function __construct(
        private Security $security,
        private EventRepository $eventRepository,
        private GuestImportRules $guestImportRules,
        private GuestImporter $guestImporter,
        private BillingReadOnlyInterface $billingReadOnly,
        private GuestImports $guestImports,
        private GuestImportRuns $guestImportRuns,
    ) {
    }

    /** Imports so far (sc-3783), newest first: each run's counts, its deadline, how many of its guests a reverse would remove and how many stay because they've arrived, and its reverse. Ahead of a guest's own page, whose id this would otherwise be read as. */
    #[Route('/api/events/{eventId}/guests/imports', name: 'guests_import_runs', methods: ['GET'], priority: 1)]
    #[InEvent(Permission::GuestsManage)]
    public function runs(string $eventId): JsonResponse
    {
        return new JsonResponse(['runs' => $this->guestImportRuns->list($this->event($eventId))]);
    }

    /** Removes the guests the run created as one removal (sc-3776), whose Undo is `DELETE` here and whose erasure is the removal's; refused 409 `import_reversed` once reversed, and 409 `import_not_reversible` past its deadline or with nothing left. Works while the organisation is read-only, as removing a guest does. */
    #[Route('/api/events/{eventId}/guests/imports/{runId}/reversal', name: 'guests_import_reverse', methods: ['POST'])]
    #[InEvent(Permission::GuestsManage)]
    public function reverse(string $eventId, string $runId): JsonResponse
    {
        return new JsonResponse($this->guestImportRuns->reverse($this->event($eventId), $runId, $this->user()));
    }

    #[Route('/api/events/{eventId}/guests/imports/{runId}/reversal', name: 'guests_import_undo_reverse', methods: ['DELETE'])]
    #[InEvent(Permission::GuestsManage)]
    public function undoReverse(string $eventId, string $runId): JsonResponse
    {
        return new JsonResponse($this->guestImportRuns->undo($this->event($eventId), $runId, $this->user()));
    }

    /** Every row or none, once per Idempotency-Key, with the file's name and the rows read from it for its run (sc-3783) (sc-127254): 400 `idempotency_key_required` without one, the first answer again for a key that created its import, 422 `idempotency_key_reused` for the key with other rows, 409 while it is still in progress. Then 403 `billing_read_only`, 422 with field errors keyed by the file's row (`rows.12.email`, `rows.12.listed`), then 403 `plan_limit_reached` or `event_capacity_reached` for the import as a whole. Answers the ids of the guests created. */
    #[Route('/api/events/{eventId}/guests/import', name: 'guests_import', methods: ['POST'])]
    #[InEvent(Permission::GuestsManage)]
    public function import(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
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
     * @return array{non-empty-list<ImportedRow>, array{file: ?string, source: GuestSource, read: int, fixed: int, skipped: int, dropped: int, kept: int}}
     */
    private function read(Request $request): array
    {
        $body = Input::body($request, Type\shape([
            'rows' => Type\vec(GuestImportRules::rowType()),
            'file' => Type\optional(Type\non_empty_string()),
            'source' => Type\optional(Type\union(Type\literal_scalar('spreadsheet'), Type\literal_scalar('pasted'))),
            'read' => Type\uint(),
            'fixed' => Type\optional(Type\uint()),
            'skipped' => Type\optional(Type\uint()),
            'dropped' => Type\optional(Type\uint()),
            'kept' => Type\optional(Type\uint()),
        ]));

        $source = GuestSource::from($body['source'] ?? 'spreadsheet');
        $file = $body['file'] ?? null;
        if (GuestSource::Spreadsheet === $source && null === $file) {
            throw new ShapeRefusal('file');
        }

        return [
            $this->guestImportRules->rows($body['rows']),
            [
                'file' => GuestSource::Pasted === $source || null === $file ? null : Str\slice($file, 0, GuestImport::FILE_MAXIMUM),
                'source' => $source,
                'read' => $body['read'],
                'fixed' => $body['fixed'] ?? 0,
                'skipped' => $body['skipped'] ?? 0,
                'dropped' => $body['dropped'] ?? 0,
                'kept' => $body['kept'] ?? 0,
            ],
        ];
    }

    private function event(string $id): Event
    {
        return $this->eventRepository->find($id) ?? throw ApiException::notFound('access.not_found');
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
    }
}
