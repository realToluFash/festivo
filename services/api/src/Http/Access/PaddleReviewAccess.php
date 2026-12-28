<?php

declare(strict_types=1);

namespace App\Http\Access;

use App\Entity\User;
use App\Http\Exception\ApiException;
use Psl\Iter;
use Psl\Str;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

final readonly class PaddleReviewAccess
{
    private const array PUBLIC_ROUTES = [
        'app_versions_minimum',
        'auth_login',
        'auth_logout',
        'auth_oauth_apple_handle',
        'auth_oauth_apple_return',
        'auth_oauth_google_return',
        'auth_oauth_provider',
        'auth_oauth_provider_attempt',
        'auth_oauth_registration_source',
        'auth_refresh',
        'auth_register',
        'auth_register_resend',
        'auth_register_resend_cooldown',
        'auth_register_verify',
        'auth_signup_availability',
        'auth_two_factor_passkey_sign_in_options',
        'auth_two_factor_verify',
        'front_page_card',
        'health',
        'pricing',
        'pricing_card',
        'pricing_offer',
        'public_account_deletion_passkey_options',
        'public_account_deletion_phone',
        'public_account_deletion_receipt',
        'public_account_deletion_start',
        'public_account_deletion_two_factor',
        'terms_in_force',
    ];

    /** Their callers prove themselves by signature or by the token in the link, and are still owed an answer after a rollback to preview. */
    private const array KEPT_OPEN_ROUTES = [
        'guest_replies_unsubscribe',
        'guest_replies_unsubscribe_post',
        'guest_replies_unsubscribe_set',
        'guest_replies_unsubscribe_status',
        'guest_unsubscribe',
        'guest_unsubscribe_post',
        'webhook_mail',
        'webhook_mail_inbound',
        'webhook_paddle',
        'webhook_sms_inbound',
        'webhook_sms_status',
        'webhook_whatsapp',
        'webhook_whatsapp_verify',
        'your_messages',
        'your_messages_set',
    ];

    private const array CHECKOUT_ROUTES = [
        'orgs_billing_checkout',
        'orgs_billing_credit_packs_checkout',
        'orgs_billing_invoice_pay',
        'orgs_billing_payment_method',
    ];

    public function __construct(
        private SignupAvailability $signup,
        private Security $security,
        #[Autowire('%env(PADDLE_REVIEW_ACCOUNT_IDS)%')]
        private string $accountIds,
        #[Autowire('%env(bool:PADDLE_CHECKOUT_ENABLED)%')]
        private bool $checkoutEnabled,
    ) {
    }

    public function requireRoute(string $route, bool $public): void
    {
        if ((!$this->checkoutEnabled || !$this->signup->isOpen()) && Iter\contains(self::CHECKOUT_ROUTES, $route)) {
            throw ApiException::notFound('access.not_found');
        }

        if ($this->signup->isOpen()) {
            return;
        }

        if (Iter\contains(['invitations_link', 'request_links_link'], $route)) {
            $user = $this->security->getUser();

            if (!$user instanceof User) {
                $this->signup->requireOpen();
            } else {
                $this->requireAccount($user);
            }

            return;
        }

        if ('orgs_create' === $route || ($public && !Iter\contains([...self::PUBLIC_ROUTES, ...self::KEPT_OPEN_ROUTES], $route))) {
            throw ApiException::notFound('access.not_found');
        }
    }

    public function requireAccount(User $user): void
    {
        if ($this->signup->isOpen()) {
            return;
        }

        foreach (Str\split($this->accountIds, ',') as $id) {
            if (Str\lowercase(Str\trim($id)) === $user->getId()->toRfc4122()) {
                return;
            }
        }

        throw ApiException::forbidden();
    }
}
