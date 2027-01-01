<?php

declare(strict_types=1);

namespace App\Domain\Guest\Link;

use App\Audit\Auditor;
use App\Domain\Guest\GuestListPublisher;
use App\Domain\Guest\Invitation\GuestInvitations;
use App\Domain\Messaging\ChangeNotices\ChangeLine;
use App\Domain\Messaging\ChangeNotices\PendingNotices;
use App\Domain\Messaging\GuestMessages\InvitationWording;
use App\Domain\Messaging\GuestReplies\GuestReplyRecorder;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\GuestReply;
use App\Http\Exception\ApiException;
use App\Repository\GuestRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Encoding\Base64;
use Psl\SecureRandom;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use SensitiveParameter;

/** One current link per guest (sc-1526): issued when they are added, copied only while the event may invite, replaced at any time. */
final readonly class InvitationLinks
{
    public const string REPLACED = 'guest.link_replaced';

    public const string TRACKED_NOTICE = 'noticeTracked';

    public const string FLAGGED = 'guest.link_flagged';

    public const string PATH = Guest::PAGE_PATH;

    public function __construct(
        private string $webOrigin,
        private GuestRepository $guestRepository,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private GuestInvitations $guestInvitations,
        private GuestListPublisher $guestListPublisher,
        private GuestReplyRecorder $guestReplyRecorder,
        private PendingNotices $pendingNotices,
        private ClockInterface $clock,
    ) {
    }

    /** 256 bits from the system's secure source, base64url without padding: 43 characters, nothing taken from the guest or the event. */
    public static function token(): string
    {
        return Base64\encode(SecureRandom\bytes(32), Base64\Variant::UrlSafe, padding: false);
    }

    /** A companion has no link of their own: the same 404 as a guest who does not exist. */
    public function linked(Guest $guest): Guest
    {
        return null === $guest->getHost() ? $guest : throw ApiException::notFound('access.not_found');
    }

    /** Refused 409 `event_state_invalid` unless the event's phase allows `invite`. */
    public function linkOf(Guest $guest): string
    {
        $this->guestInvitations->assertInvitable($guest->getEvent());

        return $this->url($guest);
    }

    /** One of the invitation email's three answers (sc-1291): the guest's own link with `?answer=` and the reply's value. Opening it records nothing; the guest confirms on the page. */
    public function answerLink(Guest $guest, GuestReply $answer): string
    {
        return $this->url($guest) . InvitationWording::answerQuery($answer);
    }

    /** Never limited by the phase: ending a link that has leaked is always possible. The audit holds who and when, never the token. */
    public function replace(Guest $guest, User $by): void
    {
        $event = $guest->getEvent();
        $this->entityManager->wrapInTransaction(function () use ($event, $guest, $by): void {
            $this->entityManager->refresh($event, LockMode::PESSIMISTIC_WRITE);
            $this->entityManager->refresh($guest);
            $guest->replaceLink(self::token(), self::token());
            $replacement = $this->auditor->record(
                self::REPLACED,
                'Guest',
                $guest->getId(),
                Actor::User,
                $by->getId(),
                $by->getName(),
                changes: [self::TRACKED_NOTICE => [null, true]],
                occurredAt: $this->clock->now(),
            );
            $this->pendingNotices->recordPendingNotice($guest, ChangeLine::LINK, $replacement->getId()->toRfc4122());
        });
        $this->guestListPublisher->publish($event);
    }

    /** The guest a token opens: null for an unknown or replaced token and for a deleted event's, so all three answer alike. */
    public function guestFor(#[SensitiveParameter] string $token): ?Guest
    {
        return '' === $token ? null : $this->guestRepository->findOneByLink($token);
    }

    /** One flag per guest until a replace clears it; a second tell changes nothing. The flag is never in the list, so publishing the list is what tells an open list to read the flags again. */
    public function flag(Guest $guest): void
    {
        if ($guest->isLinkFlagged()) {
            return;
        }

        $this->entityManager->wrapInTransaction(function () use ($guest): void {
            $guest->flagLink();
            $this->auditor->record(self::FLAGGED, 'Guest', $guest->getId());
            $this->entityManager->flush();
            $this->guestReplyRecorder->flagged($guest);
        });
        $this->guestListPublisher->publish($guest->getEvent());
    }

    /** @return list<string> */
    public function flaggedOn(Event $event): array
    {
        return Vec\map($this->guestRepository->findFlagged($event), static fn (Guest $guest): string => $guest->getId()->toRfc4122());
    }

    private function url(Guest $guest): string
    {
        return Str\trim_right($this->webOrigin, '/') . self::PATH . ($guest->getLinkToken() ?? throw ApiException::notFound('access.not_found'));
    }
}
