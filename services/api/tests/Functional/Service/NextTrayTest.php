<?php

declare(strict_types=1);

namespace App\Tests\Functional\Service;

use App\Enum\ErrorCode;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Type;

/** sc-1361: the waiter's plates per trip, and pausing a tray in hand. */
final class NextTrayTest extends ServiceTestCase
{
    #[Test]
    public function platesPerTripIsThreeUntilTheWaiterChangesItAndTheNextTrayTakesTheirNumber(): void
    {
        $this->arrive(...self::GUESTS);
        $this->fire();
        self::assertSame(3, $this->floor()['platesPerTrip']);

        $this->perTrip(1);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(1, $this->floor()['platesPerTrip'], 'kept for the event');
        self::assertCount(1, Type\vec(Type\string())->coerce($this->startTray()['plates']));

        $this->perTrip(8);
        self::assertCount(4, Type\vec(Type\string())->coerce($this->startTray()['plates']), 'every plate left, up to 8');
    }

    #[Test]
    public function aChangeLeavesATrayAlreadyStartedAsItIs(): void
    {
        $this->arrive(...self::GUESTS);
        $this->fire();
        $tray = $this->startTray();

        $this->perTrip(1);

        self::assertCount(3, Type\vec(Type\string())->coerce(self::trayOf($this->read(), Type\string()->coerce($tray['id']))['plates']));
    }

    #[Test]
    public function aNumberOutsideOneToEightIsRefusedAndChangesNothing(): void
    {
        foreach ([0, 9] as $plates) {
            $this->perTrip($plates);
            $this->assertRefused(422, ErrorCode::ValidationFailed->type());
        }

        self::assertSame(3, $this->floor()['platesPerTrip']);
    }

    #[Test]
    public function aPausedTrayKeepsItsMarksTakesNoStepUntilCarryOnAndSaysWhenAndWho(): void
    {
        $this->arrive(...self::GUESTS);
        $this->fire();
        $tray = $this->startTray();
        $id = Type\string()->coerce($tray['id']);
        $mark = self::marksOf($tray)[0];
        $this->put('/trays/' . $id . '/marks', ['plateId' => $mark['plateId'], 'item' => $mark['item'], 'mark' => 'on']);

        $this->post('/trays/' . $id . '/pause');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $paused = self::trayOf($this->read(), $id);
        self::assertSame(['at' => '2027-03-06T19:00:00.000+00:00', 'by' => ['id' => $this->owner->getId()->toRfc4122(), 'name' => 'Ifeoma Nduka']], $paused['paused']);
        self::assertSame('on', self::marksOf($paused)[0]['mark'] ?? null, 'its marks stay');

        $this->put('/trays/' . $id . '/marks', ['plateId' => $mark['plateId'], 'item' => $mark['item'], 'mark' => 'notOn']);
        $this->assertRefused(409, ErrorCode::PlateStageInvalid->type());
        self::assertSame('This tray is paused. Carry on before you change it.', $this->last()['detail'] ?? null);
        $this->post('/trays/' . $id . '/check');
        $this->assertRefused(409, ErrorCode::PlateStageInvalid->type());
        $this->post('/trays/' . $id . '/pause');
        $this->assertRefused(409, ErrorCode::PlateStageInvalid->type());

        $this->as('DELETE', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/trays/' . $id . '/pause', ['expected' => ['plates' => $this->stagesOnTray($id)]]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertNull(self::trayOf($this->read(), $id)['paused']);
        $this->put('/trays/' . $id . '/marks', ['plateId' => $mark['plateId'], 'item' => $mark['item'], 'mark' => 'notOn']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    #[Test]
    public function undoTakesAPauseBack(): void
    {
        $this->arrive(...self::GUESTS);
        $this->fire();
        $id = Type\string()->coerce($this->startTray()['id']);
        $this->post('/trays/' . $id . '/pause');

        $this->post('/undo', ['subject' => $id]);

        self::assertSame(204, $this->statusCode(), Json\encode($this->last()));
        self::assertNull(self::trayOf($this->read(), $id)['paused']);
    }

    private function perTrip(int $plates): void
    {
        $this->put('/waiters/' . $this->caller->getId()->toRfc4122() . '/plates-per-trip', ['plates' => $plates]);
    }

    /** @return array<array-key, mixed> */
    private function floor(): array
    {
        $body = $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/floor');
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return $body;
    }
}
