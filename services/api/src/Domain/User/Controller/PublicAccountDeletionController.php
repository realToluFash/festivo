<?php

declare(strict_types=1);

namespace App\Domain\User\Controller;

use App\Domain\User\AccountDeletion\AppleConfirmation;
use App\Domain\User\AccountDeletion\DeletionReader;
use App\Domain\User\AccountDeletion\PublicDeletionStart;
use App\Domain\User\Mail\AccountLanguage;
use App\Domain\User\Model\DeletionSession;
use App\Domain\User\Phone\PhoneNumberParser;
use App\Domain\User\PhoneSignIn\PhoneSignIns;
use App\Domain\User\SignInMethods\RecentProof;
use App\Domain\User\TokenIssuer;
use App\Domain\User\TwoFactor\Passkey\Passkeys;
use App\Entity\PhoneSignIn;
use App\Entity\VerificationChallenge;
use App\Enum\ErrorCode;
use App\Enum\IdentityProvider;
use App\Enum\PasskeyStep;
use App\Http\Access\Policy\PublicAccess;
use App\Http\CodeField;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\AccountDeletionRepository;
use Psl\Type;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Routing\Attribute\Route;

/** `/delete-account`, open to anybody, app or no app (sc-206806). It answers with a session that reaches the deletion alone. */
#[PublicAccess]
final readonly class PublicAccountDeletionController
{
    public function __construct(
        private PublicDeletionStart $publicDeletionStart,
        private DeletionReader $deletionReader,
        private AccountDeletionRepository $accountDeletionRepository,
        private RecentProof $recentProof,
        private Passkeys $passkeys,
        private PhoneNumberParser $phoneNumberParser,
        private CodeField $codeField,
        private RateLimiterFactoryInterface $accountDeletionCodeLimiter,
        private ClockInterface $clock,
    ) {
    }

    #[Route('/api/account-deletion/phone', name: 'public_account_deletion_phone', methods: ['POST'])]
    public function phone(Request $request): JsonResponse
    {
        $body = Input::body($request, Type\shape(['number' => Type\string(), 'countryCode' => Type\string()]));
        $phone = $this->phoneNumberParser->parse($body['number'], $body['countryCode']);
        $limit = $this->accountDeletionCodeLimiter->create($request->getClientIp() ?? 'anonymous')->consume();

        if (!$limit->isAccepted()) {
            throw ApiException::tooManyAttempts('limits.codes', $limit->getRetryAfter());
        }

        $handle = PhoneSignIns::newHandle();
        $this->publicDeletionStart->sendCode(PhoneSignIn::forDeletion(
            PhoneSignIns::hash($handle),
            $phone->number,
            $phone->countryCode,
            AccountLanguage::fromRequest(AccountLanguage::askedIn($request)),
            $this->clock->now(),
        ));

        return new JsonResponse(['handle' => $handle, 'cooldownSeconds' => VerificationChallenge::RESEND_COOLDOWN_SECONDS]);
    }

    /** One of `email` with `password`, `provider` with its `providerSignIn`, `sso` or `phone`; `two_factor_required` carries the `pendingProof` the next call sends. */
    #[Route('/api/account-deletion/start', name: 'public_account_deletion_start', methods: ['POST'])]
    public function start(Request $request): JsonResponse
    {
        $body = Input::body($request, Type\shape([
            'email' => Type\optional(Type\string()),
            'password' => Type\optional(Type\string()),
            'provider' => Type\optional(Type\backed_enum(IdentityProvider::class)),
            'providerSignIn' => Type\optional(AppleConfirmation::shape()),
            'sso' => Type\optional(Type\shape(['handle' => Type\string(), 'codeVerifier' => Type\string()])),
            'phone' => Type\optional(Type\shape(['handle' => Type\string(), 'code' => Type\string()])),
        ]));

        return self::opened(match (true) {
            isset($body['provider']) => $this->publicDeletionStart->withProvider($body['provider'], $body['providerSignIn'] ?? []),
            isset($body['sso']) => $this->publicDeletionStart->withSingleSignOn($body['sso']['handle'], $body['sso']['codeVerifier']),
            isset($body['phone']) => $this->publicDeletionStart->withPhone($body['phone']['handle'], $body['phone']['code']),
            isset($body['email'], $body['password']) => $this->publicDeletionStart->withPassword($body['email'], $body['password'], $request),
            default => throw new ApiException(ErrorCode::BadRequest, 'proof.password_or_provider'),
        });
    }

    #[Route('/api/account-deletion/passkey-options', name: 'public_account_deletion_passkey_options', methods: ['POST'])]
    public function passkeyOptions(Request $request): JsonResponse
    {
        $body = Input::body($request, Type\shape(['pendingProof' => Type\string()]));

        return new JsonResponse($this->passkeys->requestOptions($this->recentProof->holderOf($body['pendingProof']), PasskeyStep::Proof));
    }

    #[Route('/api/account-deletion/two-factor', name: 'public_account_deletion_two_factor', methods: ['POST'])]
    public function secondFactor(Request $request): JsonResponse
    {
        $body = Input::body($request, Type\shape([
            'pendingProof' => Type\string(),
            'code' => Type\optional(Type\mixed()),
            'passkey' => Type\optional(Type\dict(Type\string(), Type\mixed())),
        ]));

        return self::opened($this->publicDeletionStart->withSecondFactor(
            $body['pendingProof'],
            $this->codeField->optional($body, 'code', CodeField::FROM_APP_OR_RECOVERY),
            $body['passkey'] ?? null,
        ));
    }

    /** For a client whose answer was lost: accepting ended its session, so the proof it sent is all it has to ask with. 404 means nothing was accepted. */
    #[Route('/api/account-deletion/receipt', name: 'public_account_deletion_receipt', methods: ['POST'])]
    public function receipt(Request $request): JsonResponse
    {
        $body = Input::body($request, Type\shape(['proof' => Type\non_empty_string()]));
        $deletion = $this->accountDeletionRepository->findOneByProof(TokenIssuer::hash($body['proof'])) ?? throw ApiException::notFound('access.not_found');

        return new JsonResponse($this->deletionReader->receipt($deletion));
    }

    private static function opened(DeletionSession $session): JsonResponse
    {
        return new JsonResponse([
            'accessToken' => $session->accessToken,
            'expiresAt' => $session->expiresAt->format(\DATE_ATOM),
            'proof' => $session->proof,
            'proofExpiresAt' => $session->proofExpiresAt->format(\DATE_ATOM),
        ]);
    }
}
