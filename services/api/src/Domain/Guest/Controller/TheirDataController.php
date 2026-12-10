<?php

declare(strict_types=1);

namespace App\Domain\Guest\Controller;

use App\Domain\Guest\TheirData\CoveredRecords;
use App\Domain\Guest\TheirData\GuestErasures;
use App\Domain\Guest\TheirData\Model\CoveredRecord;
use App\Domain\Guest\TheirData\Model\RequestStart;
use App\Domain\Guest\TheirData\TheirDataExports;
use App\Domain\Organisation\Export\PreparedFiles;
use App\Domain\User\Mail\UserMailer;
use App\Entity\GuestDataExport;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\OrganisationExportStatus;
use App\Enum\Permission;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\GuestErasureRepository;
use App\Repository\OrganisationRepository;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** A guest's request (sc-30193): the records it covers, from a guest's details or from the address or number the guest wrote from, and Export their data and Erase from every event over them. For Owners and Admins. */
final readonly class TheirDataController
{
    public function __construct(
        private Security $security,
        private OrganisationRepository $organisationRepository,
        private CoveredRecords $coveredRecords,
        private TheirDataExports $theirDataExports,
        private GuestErasures $guestErasures,
        private GuestErasureRepository $guestErasureRepository,
        private PreparedFiles $preparedFiles,
        private UserMailer $userMailer,
        private ClockInterface $clock,
    ) {
    }

    /** `guest` for a guest's details, or `contact` for Data and control's find: 404 for a guest elsewhere or none, 422 `contact_required` or `contact_invalid` before anything is looked up. */
    #[Route('/api/orgs/{organisationId}/their-data', name: 'orgs_their_data', methods: ['GET'])]
    #[InOrganisation(Permission::OrganisationManage)]
    public function show(Request $request, string $organisationId): JsonResponse
    {
        $organisation = $this->organisation($organisationId);
        $guest = $request->query->get('guest');
        $start = \is_string($guest) && '' !== $guest ? RequestStart::guest($guest) : CoveredRecords::contact(Type\nullable(Type\string())->coerce($request->query->get('contact')));

        return new JsonResponse($this->page($organisation, $start, $this->user()));
    }

    /** 202 with the page; 409 `covered_records_changed`, with the page as it is now and nothing run, and 409 `guest_erased`. */
    #[Route('/api/orgs/{organisationId}/their-data/exports', name: 'orgs_their_data_export', methods: ['POST'])]
    #[InOrganisation(Permission::OrganisationManage)]
    public function export(Request $request, string $organisationId): JsonResponse
    {
        $organisation = $this->organisation($organisationId);
        [$start, $shown] = $this->asked($request);
        $user = $this->user();
        $this->changed($organisation, $start, $user, fn () => $this->theirDataExports->ask($organisation, $user, $start, $shown));

        return new JsonResponse($this->page($organisation, $start, $user), Response::HTTP_ACCEPTED);
    }

    /** The archive, once, for the person who asked while still an Owner or an Admin; anyone else gets 404, and a used or ended download 410 `export_used`. */
    #[Route('/api/orgs/{organisationId}/their-data/exports/{exportId}/download', name: 'orgs_their_data_download', methods: ['POST'])]
    #[InOrganisation(null)]
    public function download(string $organisationId, string $exportId): Response
    {
        $archive = $this->theirDataExports->download($this->organisation($organisationId), $exportId, $this->user());

        return $this->preparedFiles->response($archive->chunks, TheirDataExports::CONTENT_TYPE, $archive->name, 'their-data.zip');
    }

    /** 202 with the page, Erasing… over the records it covers until it has run; refused as an export is. */
    #[Route('/api/orgs/{organisationId}/their-data/erasures', name: 'orgs_their_data_erase', methods: ['POST'])]
    #[InOrganisation(Permission::OrganisationManage)]
    public function erase(Request $request, string $organisationId): JsonResponse
    {
        $organisation = $this->organisation($organisationId);
        [$start, $shown] = $this->asked($request);
        $user = $this->user();
        $this->changed($organisation, $start, $user, fn () => $this->guestErasures->erase($organisation, $user, $start, $shown));

        return new JsonResponse($this->page($organisation, $start, $user), Response::HTTP_ACCEPTED);
    }

    /** @return array{RequestStart, list<string>} */
    private function asked(Request $request): array
    {
        $body = Input::body($request, Type\shape([
            'guest' => Type\optional(Type\nullable(Type\string())),
            'contact' => Type\optional(Type\nullable(Type\string())),
            'records' => Type\vec(Type\string()),
        ]));
        $guest = $body['guest'] ?? null;

        return [null !== $guest && '' !== $guest ? RequestStart::guest($guest) : CoveredRecords::contact($body['contact'] ?? null), $body['records']];
    }

    /** @param callable(): mixed $action */
    private function changed(Organisation $organisation, RequestStart $start, User $user, callable $action): void
    {
        try {
            $action();
        } catch (ApiException $refused) {
            if (ErrorCode::CoveredRecordsChanged !== $refused->errorCode) {
                throw $refused;
            }

            throw new ApiException($refused->errorCode, $refused->getMessage(), members: ['page' => $this->page($organisation, $start, $user)]);
        }
    }

    /** @return array<string, mixed> */
    private function page(Organisation $organisation, RequestStart $start, User $user): array
    {
        $first = null === $start->guestId ? null : $this->coveredRecords->startGuest($organisation, $start->guestId);
        $withErased = $this->coveredRecords->of($organisation, $start, erased: true);
        $erasure = $this->guestErasureRepository->latestCovering(match (true) {
            null === $first => CoveredRecords::ids(Vec\filter($withErased, static fn (CoveredRecord $record): bool => $record->erased)),
            $first->erased => [$first->id],
            default => [],
        });
        $erasing = null !== $erasure && !$erasure->isFinished();
        $records = $erasing
            ? Vec\filter($withErased, static fn (CoveredRecord $record): bool => Iter\contains($erasure->getGuestIds(), $record->id))
            : $this->coveredRecords->of($organisation, $start);
        $export = $this->theirDataExports->latestFor($organisation, $user, $start);

        return [
            'erased' => null !== $first && $first->erased && !$erasing,
            'erasing' => $erasing,
            'erasedAt' => $erasure?->getAskedAt()->format(\DATE_ATOM),
            'records' => Vec\map($records, static fn (CoveredRecord $record): array => [
                'id' => $record->id,
                'name' => $record->name,
                'eventId' => $record->eventId,
                'eventName' => $record->eventName,
                'eventDate' => $record->eventDate,
                'match' => $record->match,
                'companionOf' => null === $record->hostId ? null : $record->hostName,
                'deletedEvent' => $record->deletedEvent,
            ]),
            'events' => Iter\count(CoveredRecords::events($records)),
            'export' => null === $export ? null : $this->exportOf($export, $user),
        ];
    }

    /** @return array<string, mixed> */
    private function exportOf(GuestDataExport $export, User $user): array
    {
        $expiresAt = $export->expiresAt();

        return [
            'id' => $export->getId()->toRfc4122(),
            'state' => match (true) {
                OrganisationExportStatus::Failed === $export->getStatus() => 'failed',
                null !== $export->getDownloadedAt() => 'used',
                null !== $export->getEndedAt() || (null !== $expiresAt && $this->clock->now() >= $expiresAt) => 'expired',
                OrganisationExportStatus::Preparing === $export->getStatus() => 'preparing',
                default => 'ready',
            },
            'expiresAt' => $expiresAt?->format(\DATE_ATOM),
            'expires' => null === $expiresAt ? null : $this->userMailer->deadline($expiresAt, $user, $this->userMailer->formattingLocaleFor($user)),
        ];
    }

    private function organisation(string $id): Organisation
    {
        return $this->organisationRepository->find($id) ?? throw ApiException::notFound('access.not_found');
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
    }
}
