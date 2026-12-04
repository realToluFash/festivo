<?php

declare(strict_types=1);

namespace App\Domain\Guest\Controller;

use App\Domain\Guest\GuestRules;
use App\Domain\Guest\Http\GuestSerialiser;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Entity\Guest;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\WhatsAppConsentHow;
use App\Http\Access\InThisEvent;
use App\Http\Access\Policy\InEvent;
use App\Http\EntityTag;
use App\Http\Exception\ApiException;
use App\Http\Input;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** The guest agreed to WhatsApp (sc-3950): a host records what the guest told them, shown as recorded by that host. */
final readonly class WhatsAppConsentController
{
    public function __construct(
        private Security $security,
        private WhatsAppConsents $whatsAppConsents,
        private GuestRules $guestRules,
        private GuestSerialiser $guestSerialiser,
    ) {
    }

    /** Refused 422 without a mobile number or without how they agreed, and 409 `whatsapp_opted_out` once the number has stopped WhatsApp, recording nothing. An agreement already in force records nothing more. Answers the guest as they now stand. */
    #[Route('/api/events/{eventId}/guests/{guestId}/whatsapp-consent', name: 'guests_whatsapp_consent', methods: ['POST'])]
    #[InEvent(Permission::GuestsManage)]
    public function record(Request $request, #[InThisEvent('guestId')] Guest $guest): JsonResponse
    {
        $how = WhatsAppConsentHow::tryFrom(Input::body($request, Type\shape(['how' => Type\optional(Type\nullable(Type\string()))]))['how'] ?? '');
        $hasNumber = null !== WhatsAppConsents::number($guest);

        if (null === $how || !$hasNumber) {
            throw ApiException::validation([
                ...$hasNumber ? [] : [$this->guestRules->violation('mobile', 'validation.whatsapp_consent_no_mobile')],
                ...null === $how ? [$this->guestRules->violation('how', 'validation.whatsapp_consent_how_choose')] : [],
            ]);
        }

        $this->whatsAppConsents->byHost($guest, $this->user(), $how);

        return new JsonResponse(['guest' => $this->guestSerialiser->details($guest, contacts: true)], Response::HTTP_OK, ['ETag' => EntityTag::of($guest->getVersion())]);
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
    }
}
