<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Address\AddressLookup;
use App\Address\Exception\AddressNotFound;
use App\Address\Exception\ProviderUnavailable;
use App\Address\Model\Suggestion;
use App\Tests\Double\CountingAddressProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Vec;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
use Symfony\Component\Clock\MockClock;
use Throwable;

/**
 * The behaviour around the provider, against a counting double.
 *
 * Each call is billable and an autocomplete field fires on keystrokes, so what
 * is never asked matters as much as what is.
 */
final class AddressLookupTest extends TestCase
{
    private const string ADA = 'planner-ada';

    private const string BAYO = 'planner-bayo';

    private const string CHIDI = 'planner-chidi';

    private const int SESSION_IDLE_SECONDS = 180;

    private const int HOLD_SECONDS = 86400;

    /**
     * Typing "Lo" on the way to "London" would otherwise be two billable
     * lookups that could never have matched anything useful.
     */
    #[Test]
    public function aQueryTooShortToMatchIsNeverAsked(): void
    {
        $provider = $this->countingProvider();
        $lookup = $this->lookup($provider);

        self::assertSame([], $lookup->suggest(self::ADA, 'l'));
        self::assertSame([], $lookup->suggest(self::ADA, 'lo'));
        self::assertSame([], $lookup->suggest(self::ADA, '  '));

        self::assertSame(0, $provider->suggestCalls);
    }

    /** Google's terms let none of its suggestions be kept, so the same words a minute later are asked again (sc-141233). */
    #[Test]
    public function theSameQueryIsAskedEachTime(): void
    {
        $provider = $this->countingProvider();
        $lookup = $this->lookup($provider);

        $lookup->suggest(self::ADA, 'london bridge');
        $lookup->suggest(self::BAYO, 'london bridge');
        $lookup->suggest(self::ADA, 'london bridge');

        self::assertSame(3, $provider->suggestCalls);
    }

    /** One pick is one billed session: every suggestion while the planner types, and the pick that ends it, carry one token. */
    #[Test]
    public function aPlannersSuggestionsAndPickAreOneSessionAndTheNextTypingStartsAnother(): void
    {
        $provider = $this->countingProvider();
        $lookup = $this->lookup($provider);

        $lookup->suggest(self::ADA, 'lon');
        $lookup->suggest(self::ADA, 'london');
        $lookup->resolve(self::ADA, 'place-1');
        $lookup->suggest(self::ADA, 'paris');

        [$first, $second, $pick, $after] = $provider->sessions;
        self::assertSame([$first, $first], [$second, $pick]);
        self::assertNotSame($first, $after);
    }

    #[Test]
    public function twoPlannersTypingAtOnceAreTwoSessions(): void
    {
        $provider = $this->countingProvider();
        $lookup = $this->lookup($provider);

        $lookup->suggest(self::ADA, 'london');
        $lookup->suggest(self::BAYO, 'london');

        self::assertNotSame($provider->sessions[0], $provider->sessions[1]);
    }

    /** A held answer is the picking planner's own: another planner's pick of the same place asks Google again. */
    #[Test]
    public function everyPickAsksTheProviderAndIsHeldForItsPlannerAlone(): void
    {
        $provider = $this->countingProvider();
        $lookup = $this->lookup($provider);

        $lookup->resolve(self::ADA, 'place-1');
        $lookup->resolve(self::ADA, 'place-1');
        $lookup->resolve(self::BAYO, 'place-1');

        self::assertSame(3, $provider->resolveCalls);
        self::assertSame('place-1', $lookup->held(self::ADA, 'place-1')?->placeId);
        self::assertNull($lookup->held(self::CHIDI, 'place-1'));
    }

    #[Test]
    public function aReleasedPickIsNoLongerHeld(): void
    {
        $lookup = $this->lookup($this->countingProvider());
        $lookup->resolve(self::ADA, 'place-1');
        $lookup->resolve(self::BAYO, 'place-1');

        $lookup->release(self::ADA, 'place-1');

        self::assertNull($lookup->held(self::ADA, 'place-1'));
        self::assertNotNull($lookup->held(self::BAYO, 'place-1'));
    }

    /** Google content may be kept a day at most: a pick never saved is gone after it (sc-141233). */
    #[Test]
    public function aPickNotSavedWithinTheHoldIsNoLongerHeld(): void
    {
        $clock = new MockClock();
        $lookup = $this->lookup($this->countingProvider(), $clock);
        $lookup->resolve(self::ADA, 'place-1');

        $clock->sleep(self::HOLD_SECONDS - 1);
        self::assertNotNull($lookup->held(self::ADA, 'place-1'));

        $clock->sleep(2);
        self::assertNull($lookup->held(self::ADA, 'place-1'));
    }

    /** A planner who stops typing and comes back later is billed a new session, not the old one. */
    #[Test]
    public function aSessionIdleLongerThanItsWindowIsReplaced(): void
    {
        $clock = new MockClock();
        $provider = $this->countingProvider();
        $lookup = $this->lookup($provider, $clock);

        $lookup->suggest(self::ADA, 'lon');
        $clock->sleep(self::SESSION_IDLE_SECONDS - 1);
        $lookup->suggest(self::ADA, 'london');
        $clock->sleep(self::SESSION_IDLE_SECONDS - 1);
        $lookup->suggest(self::ADA, 'london b');
        $clock->sleep(self::SESSION_IDLE_SECONDS + 1);
        $lookup->suggest(self::ADA, 'london br');

        [$first, $second, $third, $after] = $provider->sessions;
        self::assertSame([$first, $first], [$second, $third]);
        self::assertNotSame($first, $after);
    }

    /** A query is free text; a cache key may not contain what somebody types, nor a place ID. */
    #[Test]
    public function reservedCharactersDoNotBreakTheCache(): void
    {
        $lookup = $this->lookup($this->countingProvider());

        $lookup->suggest(self::ADA, '{curly} @at :colon /slash');
        $lookup->resolve(self::ADA, '{curly}:@/');

        self::assertNotNull($lookup->held(self::ADA, '{curly}:@/'));
    }

    /**
     * "We cannot ask" and "no such address" must stay distinguishable. The
     * first is never a reason to stop somebody saving a venue they typed out
     * themselves.
     */
    #[Test]
    public function anOutageIsNotReportedAsAMissingAddress(): void
    {
        $provider = $this->countingProvider(suggestThrows: new ProviderUnavailable('down'));

        $this->expectException(ProviderUnavailable::class);
        $this->lookup($provider)->suggest(self::ADA, 'london bridge');
    }

    #[Test]
    public function aMissingAddressIsNotReportedAsAnOutage(): void
    {
        $provider = $this->countingProvider(resolveThrows: new AddressNotFound('nope'));

        $this->expectException(AddressNotFound::class);
        $this->lookup($provider)->resolve(self::ADA, 'node:404');
    }

    /** A failure is never remembered. */
    #[Test]
    public function aFailedLookupIsRetriedRatherThanRemembered(): void
    {
        $provider = $this->countingProvider(suggestThrows: new ProviderUnavailable('down'));
        $lookup = $this->lookup($provider);

        foreach (\range(1, 3) as $_) {
            try {
                $lookup->suggest(self::ADA, 'london bridge');
            } catch (ProviderUnavailable) {
                // expected
            }
        }

        self::assertSame(3, $provider->suggestCalls);
    }

    /** Two places that read the same are a guess a host cannot make. */
    #[Test]
    public function ofTwoSuggestionsThatReadTheSameTheHigherRankedStays(): void
    {
        $provider = $this->countingProvider(suggestions: [
            new Suggestion('way:1', 'Praça do Comércio', 'Lisboa, Portugal'),
            new Suggestion('way:2', 'Praça do Comércio', 'Lisboa, Portugal'),
            new Suggestion('node:3', 'Praça do Comércio 1', 'Lisboa, Portugal'),
        ]);

        self::assertSame(['way:1', 'node:3'], $this->ids($this->lookup($provider)->suggest(self::ADA, 'praça do comércio')));
        self::assertSame(1, $provider->suggestCalls);
    }

    #[Test]
    public function suggestionsThatDifferOnlyInLetterCaseOrOuterSpacesReadTheSame(): void
    {
        $provider = $this->countingProvider(suggestions: [
            new Suggestion('way:1', 'Praça do Comércio', 'Lisboa, Portugal'),
            new Suggestion('way:2', 'PRAÇA DO COMÉRCIO', 'lisboa, portugal'),
            new Suggestion('way:3', '  Praça do Comércio ', ' Lisboa, Portugal  '),
        ]);

        self::assertSame(['way:1'], $this->ids($this->lookup($provider)->suggest(self::ADA, 'praça do comércio')));
        self::assertSame(1, $provider->suggestCalls);
    }

    #[Test]
    public function theSameNameOnDifferentLinesIsTwoPlaces(): void
    {
        $provider = $this->countingProvider(suggestions: [
            new Suggestion('way:1', 'Praça do Comércio', 'Lisboa, Portugal'),
            new Suggestion('way:2', 'Praça do Comércio', 'Coimbra, Portugal'),
        ]);

        self::assertSame(['way:1', 'way:2'], $this->ids($this->lookup($provider)->suggest(self::ADA, 'praça do comércio')));
        self::assertSame(1, $provider->suggestCalls);
    }

    #[Test]
    public function aNameWithNoLineMatchesOnlyTheSameNameWithNoLine(): void
    {
        $provider = $this->countingProvider(suggestions: [
            new Suggestion('way:1', 'Praça do Comércio'),
            new Suggestion('way:2', 'Praça do Comércio', 'Lisboa, Portugal'),
            new Suggestion('way:3', 'praça do comércio'),
        ]);

        self::assertSame(['way:1', 'way:2'], $this->ids($this->lookup($provider)->suggest(self::ADA, 'praça do comércio')));
        self::assertSame(1, $provider->suggestCalls);
    }

    /**
     * @param list<Suggestion> $suggestions
     *
     * @return list<string>
     */
    private function ids(array $suggestions): array
    {
        return Vec\map($suggestions, static fn (Suggestion $suggestion): string => $suggestion->id);
    }

    private function lookup(CountingAddressProvider $provider, ?MockClock $clock = null): AddressLookup
    {
        return new AddressLookup($provider, new ArrayAdapter(clock: $clock));
    }

    /** @param list<Suggestion>|null $suggestions */
    private function countingProvider(
        ?Throwable $suggestThrows = null,
        ?Throwable $resolveThrows = null,
        ?array $suggestions = null,
    ): CountingAddressProvider {
        return new CountingAddressProvider($suggestThrows, $resolveThrows, $suggestions);
    }
}
