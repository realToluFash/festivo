<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp;

use App\Enum\WhatsAppCategory;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** Soirely's approved WhatsApp notice that the hosts have written (sc-110578): its name at Meta, and the category Meta approved it in, which prices it before the send. */
final readonly class WhatsAppNoticeTemplate
{
    public WhatsAppCategory $category;

    public function __construct(
        #[Autowire(env: 'WHATSAPP_NOTICE_TEMPLATE')]
        public string $name,
        #[Autowire(env: 'WHATSAPP_NOTICE_CATEGORY')]
        string $category,
    ) {
        $this->category = WhatsAppCategory::from($category);
    }
}
