<?php

declare(strict_types=1);

namespace App\Tests\Functional\Doctrine;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\BudgetLine;
use App\Entity\BudgetTemplate;
use App\Entity\BudgetTemplateLine;
use App\Entity\Dish;
use App\Entity\DishVariant;
use App\Entity\Event;
use App\Entity\MenuCourse;
use App\Entity\MenuDish;
use App\Entity\MenuDishVariant;
use App\Entity\Organisation;
use App\Entity\Passkey;
use App\Entity\Payer;
use App\Entity\PayerPart;
use App\Entity\PaymentReminderSend;
use App\Entity\PaymentReminderSendRow;
use App\Entity\TwoFactorFactor;
use App\Entity\User;
use App\Enum\CostBasis;
use App\Enum\CostCategory;
use App\Enum\EventType;
use App\Tests\FunctionalTestCase;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use PHPUnit\Framework\Attributes\Test;
use ReflectionNamedType;
use ReflectionProperty;
use Symfony\Component\Uid\Uuid;

final class BigintPropertiesTest extends FunctionalTestCase
{
    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $user;

    private Organisation $organisation;

    private Event $event;

    protected function setUp(): void
    {
        parent::setUp();
        $this->user = self::service(UserRegistrar::class)->register('bigint@example.com', 'Bigint', self::PASSWORD)->user;
        $this->organisation = self::service(OrganisationFounder::class)->found($this->user, 'Bigint Events', 'GB', 'Europe/London');
        $this->event = new Event($this->organisation, 'Gala', EventType::Gala, new DateTimeImmutable('2030-05-01T14:00:00+00:00'), new DateTimeImmutable('2030-05-01T23:00:00+00:00'), 'GBP');
        self::em()->persist($this->event);
        self::em()->flush();
    }

    #[Test]
    public function everyBigintColumnIsAnIntProperty(): void
    {
        $offenders = [];

        foreach (self::em()->getMetadataFactory()->getAllMetadata() as $metadata) {
            foreach ($metadata->fieldMappings as $field => $mapping) {
                if (Types::BIGINT !== $mapping->type) {
                    continue;
                }

                $type = new ReflectionProperty($metadata->getName(), $field)->getType();
                $nullable = $mapping->nullable ?? false;

                if (!$type instanceof ReflectionNamedType || 'int' !== $type->getName() || $type->allowsNull() !== $nullable) {
                    $offenders[] = $metadata->getReflectionClass()->getShortName() . '::' . $field;
                }
            }
        }

        self::assertSame([], $offenders, 'A BIGINT column hydrates as an int, so its property is typed int, or ?int when the column is nullable.');
    }

    #[Test]
    public function aMenuDishAndItsVariantReadAndSavedUnchangedWriteNothing(): void
    {
        $course = new MenuCourse($this->event, 'Main', null, 0);
        $dish = new MenuDish($course, null, 'Jollof rice', null, [], [], 0);
        $dish->setCostMinor(1250);
        $variant = new MenuDishVariant($dish, 'Plate', false, [], [], 900, 0);

        $this->assertNothingWritten([$dish, $variant], $course, $dish, $variant);
    }

    #[Test]
    public function aLibraryDishAndItsVariantReadAndSavedUnchangedWriteNothing(): void
    {
        $dish = new Dish($this->organisation, 'Suya', null, [], []);
        $dish->setLastPrice(1500, 'GBP');
        $variant = new DishVariant($dish, 'Skewer', false, [], [], 0);
        $variant->setLastPrice(700, 'GBP');

        $this->assertNothingWritten([$dish, $variant], $dish, $variant);
    }

    #[Test]
    public function aBudgetTemplateLineReadAndSavedUnchangedWritesNothing(): void
    {
        $template = new BudgetTemplate($this->organisation, 'Gala', EventType::Gala, 'GBP', $this->user);
        $line = new BudgetTemplateLine($template, 'Flowers', CostCategory::Flowers, CostBasis::Fixed, 40000, null, 46000);

        $this->assertNothingWritten([$line], $template, $line);
    }

    #[Test]
    public function aPayerPartReadAndSavedUnchangedWritesNothing(): void
    {
        $line = new BudgetLine($this->event, 'Venue', CostCategory::Venue, CostBasis::Fixed, 500000, null);
        $payer = new Payer($this->event, 'Bride', null);
        $part = new PayerPart($line, $payer, 250000);

        $this->assertNothingWritten([$part], $line, $payer, $part);
    }

    #[Test]
    public function aPasskeyReadAndSavedUnchangedWritesNothing(): void
    {
        $passkey = new Passkey($this->user, 'credential', 'public key', Uuid::v4()->toRfc4122(), false, 42, new DateTimeImmutable('2030-01-01T00:00:00+00:00'));

        $this->assertNothingWritten([$passkey], $passkey);
    }

    #[Test]
    public function aTwoFactorFactorReadAndSavedUnchangedWritesNothing(): void
    {
        $factor = new TwoFactorFactor($this->user, 'encrypted secret');
        $factor->accepted(63000000);

        $this->assertNothingWritten([$factor], $factor);
    }

    #[Test]
    public function aPaymentReminderSendRowReadAndSavedUnchangedWritesNothing(): void
    {
        $send = new PaymentReminderSend(Uuid::v7(), new DateTimeImmutable('2030-01-01T00:00:00+00:00'));
        $row = new PaymentReminderSendRow($send, 0, Uuid::v7(), $this->event, 'Florist', 'Deposit', 120000);

        $this->assertNothingWritten([$row], $send, $row);
    }

    /** @param list<object> $checked */
    private function assertNothingWritten(array $checked, object ...$rows): void
    {
        foreach ($rows as $row) {
            self::em()->persist($row);
        }

        self::em()->flush();
        $ids = [];

        foreach ($checked as $entity) {
            $ids[] = [$entity::class, self::em()->getClassMetadata($entity::class)->getIdentifierValues($entity)];
        }

        self::em()->clear();
        $unitOfWork = self::em()->getUnitOfWork();

        foreach ($ids as [$class, $id]) {
            $read = self::em()->find($class, $id) ?? self::fail('The row was not read back.');
            $unitOfWork->computeChangeSets();

            self::assertSame([], $unitOfWork->getEntityChangeSet($read), $class . ' read and saved unchanged would issue an UPDATE.');
        }
    }
}
