<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Assistant;

use App\Entity\EnquiryNote;
use App\Locale\VisibleText;
use Psl\Iter;

/** The newest notes, whole, while they total 24,000 characters or fewer as the enquiry counts them; the first that would pass it stops the rest (sc-31233, Decided, 7 Nov). */
final readonly class SentNotes
{
    public const int CAP = 24_000;

    /**
     * @param list<SentNote> $sent newest first
     */
    private function __construct(
        public array $sent,
        public int $unread,
    ) {
    }

    /** @param list<EnquiryNote> $notes newest first, as Notes lists them */
    public static function of(array $notes): self
    {
        $sent = [];
        $total = 0;

        foreach ($notes as $note) {
            $total += VisibleText::length($note->getText());

            if ($total > self::CAP) {
                break;
            }

            $sent[] = new SentNote($note->getId(), $note->getWrittenAt(), ContactScrub::text($note->getText()));
        }

        return new self($sent, Iter\count($notes) - Iter\count($sent));
    }

    public function named(string $id): ?SentNote
    {
        foreach ($this->sent as $note) {
            if ($note->id->toRfc4122() === $id) {
                return $note;
            }
        }

        return null;
    }
}
