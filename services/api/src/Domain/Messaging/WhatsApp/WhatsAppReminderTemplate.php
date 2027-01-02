<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp;

use App\Enum\AnswerDue;
use App\Enum\WhatsAppCategory;
use Psl\Iter;
use Psl\Vec;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** Reminders to answer's WhatsApp templates: page-only (sc-181859), and the two that carry the answers (sc-187551). Each is usable in a language only while Meta has it approved there as Utility, never paused, disabled or Marketing. */
final readonly class WhatsAppReminderTemplate
{
    public function __construct(
        private WhatsAppApprovals $approvals,
        #[Autowire(env: 'WHATSAPP_ANSWER_REMINDER_TEMPLATE')]
        public string $name,
        #[Autowire(env: 'WHATSAPP_ANSWER_REMINDER_NO_REPLY_TEMPLATE')]
        public string $noReplyName,
        #[Autowire(env: 'WHATSAPP_ANSWER_REMINDER_NOT_SURE_TEMPLATE')]
        public string $notSureName,
    ) {
    }

    /** @param list<AnswerDue> $owed null when it asks for names or meals too */
    public function answersFor(array $owed): ?string
    {
        return match (true) {
            [AnswerDue::Reply] === $owed => $this->noReplyName,
            [] !== $owed && Iter\all($owed, static fn (AnswerDue $due): bool => AnswerDue::NotSure === $due || AnswerDue::AskAgain === $due) => $this->notSureName,
            default => null,
        };
    }

    /** @param list<AnswerDue> $owed */
    public function forGuest(array $owed, string $locale): string
    {
        $answers = $this->answersFor(Vec\values($owed));

        return null !== $answers && true === $this->availableAtHandOver($answers, $locale) ? $answers : $this->name;
    }

    public function available(string $locale): bool
    {
        return WhatsAppCategory::Utility === ($this->approvals->categories($this->name)[$locale] ?? null);
    }

    /** Null when Meta could not be asked. */
    public function availableAtHandOver(string $template, string $locale): ?bool
    {
        $categories = $this->approvals->categoriesAtHandOver($template);

        return null === $categories ? null : WhatsAppCategory::Utility === ($categories[$locale] ?? null);
    }

    public function isItsOwn(string $template): bool
    {
        return Iter\contains([$this->name, $this->noReplyName, $this->notSureName], $template);
    }
}
