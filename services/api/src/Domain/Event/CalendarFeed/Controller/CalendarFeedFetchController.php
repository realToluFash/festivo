<?php

declare(strict_types=1);

namespace App\Domain\Event\CalendarFeed\Controller;

use App\Deletion\RestoreWindow;
use App\Domain\Enquiry\EnquiryViewers;
use App\Domain\Event\CalendarFeed\CalendarFeedResponse;
use App\Domain\Event\CalendarFeed\CalendarFeedWriter;
use App\Domain\User\Mail\AccountLanguage;
use App\Entity\Consultation;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\PlanFeature;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Access\Interfaces\PlanFeaturesInterface;
use App\Http\Access\Policy\PublicAccess;
use App\Http\Exception\ApiException;
use App\Http\LinkTokens;
use App\Repository\CalendarFeedRepository;
use App\Repository\ConsultationRepository;
use App\Repository\EventRepository;
use DateTimeImmutable;
use Psr\Clock\ClockInterface;
use SensitiveParameter;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Translation\LocaleSwitcher;

/**
 * The subscription a calendar app fetches (sc-3626). The token is its only credential, so whose it is and what they may see are read again on every fetch: a member who left or was suspended gets the same 404, and a Member's has only the events they have a role on (sc-29912) as a link that never existed.
 */
#[PublicAccess]
final readonly class CalendarFeedFetchController
{
    public function __construct(
        private CalendarFeedRepository $calendarFeedRepository,
        private EventRepository $eventRepository,
        private MembershipDirectoryInterface $membershipDirectory,
        private CalendarFeedWriter $calendarFeedWriter,
        private AccountLanguage $accountLanguage,
        private LocaleSwitcher $localeSwitcher,
        private RateLimiterFactoryInterface $calendarFeedTokenLimiter,
        private ClockInterface $clock,
        private ConsultationRepository $consultationRepository,
        private EnquiryViewers $enquiryViewers,
        private PlanFeaturesInterface $planFeatures,
    ) {
    }

    // @mago-expect lint:no-literal-password the pattern of the link's token, not a token
    #[Route('/api/calendar-feeds/{token}.ics', name: 'calendar_feed', requirements: ['token' => '[A-Za-z0-9_-]{43}'], methods: ['GET'])]
    public function fetch(Request $request, #[SensitiveParameter] string $token): Response
    {
        $hash = LinkTokens::hash($token);
        $limit = $this->calendarFeedTokenLimiter->create($hash)->consume();

        if (!$limit->isAccepted()) {
            throw ApiException::tooManyAttempts('limits.calendar_feed', $limit->getRetryAfter());
        }

        $feed = $this->calendarFeedRepository->findOneByTokenHash($hash) ?? throw ApiException::notFound('access.not_found');
        $user = $feed->getUser();
        $organisation = $feed->getOrganisation();
        $scope = $this->membershipDirectory->eventScopeIn($user, $organisation->getId()) ?? throw ApiException::notFound('access.not_found');

        if ($scope->organisation->isHeldForTwoFactor()) {
            throw ApiException::notFound('access.not_found');
        }

        $now = $this->clock->now();
        $events = $this->eventRepository->findForCalendarFeed($organisation, RestoreWindow::openForDeletionsAfter($now), $scope->onlyFor);
        $consultations = $this->consultations($organisation, $user, $now);
        $body = $this->localeSwitcher->runWithLocale(
            $this->accountLanguage->of($user),
            fn (): string => $this->calendarFeedWriter->write($organisation, $events, $scope, $now, $consultations),
        );

        return CalendarFeedResponse::of($request, $body);
    }

    /** @return list<Consultation> those the person sees, none off a plan with enquiries, a cancelled one while a called-off event would stay (sc-31228) */
    private function consultations(Organisation $organisation, User $user, DateTimeImmutable $now): array
    {
        if (!$this->planFeatures->unlocks($organisation->getId(), PlanFeature::Enquiries)) {
            return [];
        }

        $viewer = $this->enquiryViewers->of($organisation, $user);

        return $this->consultationRepository->findSeenBy($organisation, $viewer->membership, $viewer->manages, RestoreWindow::openForDeletionsAfter($now));
    }
}
