<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Model;

use App\Domain\Messaging\WhatsApp\Model\WhatsAppTemplateMessage;
use App\Enum\DeliveryNotSentReason;
use App\Enum\WhatsAppCategory;

/** What one channel sends one person, already in their language. Only the bell draws `lines` as rows, opens `place` and keeps a `thread`. */
final readonly class RenderedNotification
{
    /**
     * @param list<string>             $lines        one per line under the subject, already in order
     * @param ?string                  $thread       the member's one unread item it updates rather than adding another; with an empty subject, it removes that item
     * @param ?string                  $threadFrom   the source an item it starts begins with
     * @param bool                     $reopens      the thread keeps one item, read or unread: a new one turns the member's read item unread again and leaves no other (sc-4331)
     * @param bool                     $quiet        only rewrites the member's unread item in the thread, neither re-dating nor announcing it
     * @param bool                     $silent       a push to the app alone, on its silent channel and passive on iOS: the run-of-show card (sc-66580)
     * @param ?string                  $unsubscribe  an email's one-click unsubscribe URL (RFC 8058), sent as its List-Unsubscribe
     * @param ?string                  $senderName   an email's From name, "{organisation} via Soirely" for a guest's notice (sc-3942)
     * @param bool                     $notYetUrgent an Event day push sent over 24 hours before the person's start, which goes as an ordinary push (sc-4333)
     * @param ?WhatsAppTemplateMessage $whatsApp     the approved template a WhatsApp message goes as, `body` being its words as the preview shows them (sc-110578)
     * @param ?string                  $actions      the app's notification category whose buttons an app push carries: S3's Can't make it (sc-112423)
     * @param ?MailAttachment          $attachment   a file an email carries: a contract invoice's PDF (sc-613)
     * @param ?string                  $html         an email's HTML part beside `body`, its plain-text part, when written by the type: the invitation's (sc-3971); a member's is written from `body` (sc-99470)
     * @param ?string                  $code         the one-time code an account email carries on a line of its own
     * @param bool                     $headed       an email's first line is the heading Soirely writes for it, worded apart from its subject (sc-125138)
     * @param bool                     $accountMail  an account or security email, which goes on the Account stream (sc-557)
     * @param ?string                  $preview      an email's preview text when it is not its first body line (sc-163882)
     */
    public function __construct(
        public string $subject,
        public string $body,
        public array $lines = [],
        public ?string $place = null,
        public ?string $thread = null,
        public ?string $threadFrom = null,
        public bool $quiet = false,
        public bool $silent = false,
        public ?string $unsubscribe = null,
        public bool $reopens = false,
        public ?string $senderName = null,
        public bool $notYetUrgent = false,
        public ?WhatsAppTemplateMessage $whatsApp = null,
        public ?string $actions = null,
        public ?MailAttachment $attachment = null,
        public ?string $html = null,
        public ?string $code = null,
        public bool $headed = false,
        public bool $accountMail = false,
        public ?string $preview = null,
        public ?string $replyTo = null,
        public bool $whatsAppSession = false,
        public ?WhatsAppCategory $whatsAppRate = null,
        public ?DeliveryNotSentReason $notSent = null,
    ) {
    }

    /** The same email answered to the event's reply address, where its guests' replies land (sc-3976). */
    public function withReplyTo(?string $replyTo): self
    {
        return new self($this->subject, $this->body, $this->lines, $this->place, $this->thread, $this->threadFrom, $this->quiet, $this->silent, $this->unsubscribe, $this->reopens, $this->senderName, $this->notYetUrgent, $this->whatsApp, $this->actions, $this->attachment, $this->html, $this->code, $this->headed, $this->accountMail, $this->preview, $replyTo, $this->whatsAppSession, $this->whatsAppRate, $this->notSent);
    }
}
