<?php

declare(strict_types=1);

namespace App\Domain\Billing\Cancellation\Controller;

use App\Domain\Billing\Cancellation\CancellationDesk;
use App\Domain\Billing\Cancellation\CancellationLoader;
use App\Domain\Billing\Cancellation\CancellationView;
use App\Domain\User\Mail\UserMailer;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\SupportPermission;
use App\Http\Access\Policy\SupportStaff;
use App\Http\Exception\ApiException;
use App\Http\Input;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/** An organisation's immediate cancellations and notice evidence for billing support (sc-202823). A form is its fields as typed; a refusal names the field. */
final readonly class SupportCancellationController
{
    private const string PATH = '/api/support/organisations/{organisationId}/billing/cancellations';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private CancellationDesk $cancellationDesk,
        private CancellationLoader $cancellationLoader,
        private Security $security,
        private UserMailer $userMailer,
    ) {
    }

    #[Route(self::PATH, name: 'support_billing_cancellations', methods: ['GET'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function list(string $organisationId): JsonResponse
    {
        return new JsonResponse(CancellationView::of($this->cancellationLoader->of($this->organisationOf($organisationId))));
    }

    #[Route(self::PATH, name: 'support_billing_cancellation_record', methods: ['POST'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function record(Request $request, string $organisationId): JsonResponse
    {
        $organisation = $this->organisationOf($organisationId);

        return new JsonResponse(['told' => $this->cancellationDesk->record($organisation, $this->staff(), self::form($request), $this->userMailer->answeredFormattingLocale())]);
    }

    /** Whether the form as it stands has to ask which cancellation the message is for. */
    #[Route(self::PATH . '/question', name: 'support_billing_cancellation_question', methods: ['POST'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function question(Request $request, string $organisationId): JsonResponse
    {
        return new JsonResponse(['question' => $this->cancellationDesk->question($this->organisationOf($organisationId), self::form($request))]);
    }

    #[Route(self::PATH . '/{cancellationId}/{act}', name: 'support_billing_cancellation_act', requirements: ['act' => 'sent|purchase|handoff|acknowledged|kept|proof|follow|match|close|reopen'], methods: ['POST'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function act(Request $request, string $organisationId, string $cancellationId, string $act): JsonResponse
    {
        $organisation = $this->organisationOf($organisationId);

        return new JsonResponse(['told' => $this->cancellationDesk->act($organisation, $this->staff(), $cancellationId, $act, self::form($request), $this->userMailer->answeredFormattingLocale())]);
    }

    #[Route('/api/support/organisations/{organisationId}/billing/invoices/{invoiceId}/notice-evidence', name: 'support_billing_notice_evidence', methods: ['POST'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function notice(Request $request, string $organisationId, string $invoiceId): JsonResponse
    {
        $this->cancellationDesk->notice($this->organisationOf($organisationId), $this->staff(), $invoiceId, self::form($request), $this->userMailer->answeredFormattingLocale());

        return new JsonResponse(null, Response::HTTP_NO_CONTENT);
    }

    /** @return array<string, string> */
    private static function form(Request $request): array
    {
        return Input::body($request, Type\shape(['form' => Type\dict(Type\string(), Type\string())]))['form'];
    }

    private function staff(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new LogicException('The access layer lets only an account through.');
    }

    private function organisationOf(string $organisationId): Organisation
    {
        return (Uuid::isValid($organisationId) ? $this->entityManager->find(Organisation::class, Uuid::fromString($organisationId)) : null)
            ?? throw new ApiException(ErrorCode::NotFound, 'access.not_found', members: ['organisation' => 'unknown']);
    }
}
