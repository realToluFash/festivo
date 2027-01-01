<?php

declare(strict_types=1);

namespace App\Domain\User\Controller;

use App\Domain\User\AccountDeletion\AccountDeleter;
use App\Domain\User\AccountDeletion\AppleConfirmation;
use App\Domain\User\AccountDeletion\DeletionProof;
use App\Domain\User\AccountDeletion\DeletionReader;
use App\Domain\User\Mail\UserMailer;
use App\Domain\User\PhoneSignIn\PhoneSignIns;
use App\Entity\User;
use App\Entity\VerificationChallenge;
use App\Enum\ErrorCode;
use App\Http\Access\OpenToAccountDeletion;
use App\Http\Access\Policy\Authenticated;
use App\Http\CodeField;
use App\Http\Exception\ApiException;
use App\Http\Input;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** Your account, Delete your account (sc-206806): what it takes, the proof, Apple's own confirmation, then the request itself. */
#[Authenticated]
#[OpenToAccountDeletion]
final readonly class AccountDeletionController
{
    public function __construct(
        private Security $security,
        private DeletionReader $deletionReader,
        private DeletionProof $deletionProof,
        private AppleConfirmation $appleConfirmation,
        private AccountDeleter $accountDeleter,
        private UserMailer $userMailer,
        private CodeField $codeField,
    ) {
    }

    #[Route('/api/account/deletion', name: 'account_deletion', methods: ['GET'])]
    public function read(): JsonResponse
    {
        return new JsonResponse($this->deletionReader->describe($this->user()));
    }

    /** To the account's own number; its countdown, resend and text-instead are the phone sign-in's, by the handle. */
    #[Route('/api/account/deletion/phone-code', name: 'account_deletion_phone_code', methods: ['POST'])]
    public function phoneCode(): JsonResponse
    {
        $handle = PhoneSignIns::newHandle();
        $this->deletionProof->sendCode($this->user(), PhoneSignIns::hash($handle), $this->userMailer->localeFor($this->user()));

        return new JsonResponse(['handle' => $handle, 'cooldownSeconds' => VerificationChallenge::RESEND_COOLDOWN_SECONDS]);
    }

    /** One of `password`, `provider` with its `providerSignIn`, `sso` or `phone`; then as `/api/auth/proof`. */
    #[Route('/api/account/deletion/proof', name: 'account_deletion_proof', methods: ['POST'])]
    public function prove(Request $request): JsonResponse
    {
        $body = Input::body($request, DeletionProof::shape());
        [$proof, $expiresAt] = $this->deletionProof->prove($this->user(), $body, $this->codeField->optional($body, 'code', CodeField::FROM_APP_OR_RECOVERY));

        return new JsonResponse(['proof' => $proof, 'expiresAt' => $expiresAt->format(\DATE_ATOM)]);
    }

    #[Route('/api/account/deletion/apple', name: 'account_deletion_apple', methods: ['POST'])]
    public function confirmWithApple(Request $request): Response
    {
        $read = $this->appleConfirmation->read(Input::body($request, AppleConfirmation::shape()));
        $this->appleConfirmation->keep($this->user(), $read['claims'], $read['grant']);

        return new Response(null, Response::HTTP_NO_CONTENT);
    }

    /** Sent when the person leaves the flow; one never sent lapses by itself. */
    #[Route('/api/account/deletion/apple', name: 'account_deletion_apple_discard', methods: ['DELETE'])]
    public function discardApple(): Response
    {
        $this->appleConfirmation->discard($this->user());

        return new Response(null, Response::HTTP_NO_CONTENT);
    }

    #[Route('/api/account/deletion', name: 'account_deletion_accept', methods: ['POST'])]
    public function accept(Request $request): JsonResponse
    {
        $body = Input::body($request, Type\shape([
            'proof' => Type\optional(Type\nullable(Type\string())),
            'withoutApple' => Type\optional(Type\bool()),
        ]));

        return new JsonResponse($this->deletionReader->receipt($this->accountDeleter->accept($this->user(), $body['proof'] ?? null, $body['withoutApple'] ?? false)), Response::HTTP_ACCEPTED);
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        if (!$user instanceof User) {
            throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
        }

        return $user;
    }
}
