<?php

declare(strict_types=1);

// For UsageRaceTest, in its own process. "buy <organisation id> <transaction>" pays for a pack of 1,000 credits; "hold <organisation id>" reserves one SMS and prints its id.
// "adjust <event> <adjustment> <action> <transaction>" hears Paddle say the whole payment was adjusted, and prints applied or what stopped it; "hand-off <reservation id>" prints handed or stopped.
// "start <event> <type> <organisation id>" hears Paddle start a Solo subscription for it, and prints started.

use App\Domain\Billing\Credits\PackPayments;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\UsageMeter;
use App\Entity\CreditPackPurchase;
use App\Entity\Organisation;
use App\Enum\UsageKind;
use App\Integrations\Paddle\PaddleApi;
use App\Integrations\Paddle\PaddleEvents;
use App\Integrations\Paddle\PaddleInvoices;
use App\Integrations\Paddle\PaddleSubscriptions;
use App\Kernel;
use App\Repository\SubscriptionRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psl\IO;
use Psl\Json;
use Psl\Type;
use Symfony\Component\Clock\NativeClock;
use Symfony\Component\DependencyInjection\ContainerInterface;
use Symfony\Component\Dotenv\Dotenv;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Uid\Uuid;

require \dirname(__DIR__, 3) . '/vendor/autoload.php';

$arguments = Type\vec(Type\string())->coerce($argv);
$_SERVER['APP_ENV'] = 'test';
$_ENV['APP_ENV'] = 'test';
new Dotenv()->bootEnv(\dirname(__DIR__, 3) . '/.env');

$kernel = new Kernel('test', true);
$kernel->boot();
$container = Type\instance_of(ContainerInterface::class)->coerce($kernel->getContainer()->get('test.service_container'));
$entityManager = Type\instance_of(EntityManagerInterface::class)->coerce($container->get(EntityManagerInterface::class));
$now = new NativeClock('UTC')->now();

if ('buy' === $arguments[1]) {
    $organisation = Type\instance_of(Organisation::class)->coerce($entityManager->find(Organisation::class, $arguments[2]));
    $account = Type\instance_of(SubscriptionRepository::class)->coerce($container->get(SubscriptionRepository::class))->findCurrentOf($organisation->getId())->getBillingAccount();
    $payments = Type\instance_of(PackPayments::class)->coerce($container->get(PackPayments::class));
    $entityManager->wrapInTransaction(static function () use ($entityManager, $arguments, $account, $organisation, $payments, $now): void {
        $entityManager->persist(new CreditPackPurchase($arguments[3], $account, $organisation, null, 1000, $now));
        $entityManager->flush();
        $payments->paid($arguments[3], $now);
    });

    exit(0);
}

$meter = Type\instance_of(UsageMeter::class)->coerce($container->get(UsageMeter::class));

if ('hold' === $arguments[1]) {
    IO\write($meter->reserve(Uuid::fromString($arguments[2]), new MeteredUse(UsageKind::Sms, 1, 'NG'))->reservationId->toRfc4122());

    exit(0);
}

if ('hand-off' === $arguments[1]) {
    IO\write($meter->handOff(Uuid::fromString($arguments[2])) ? 'handed' : 'stopped');

    exit(0);
}

if ('start' === $arguments[1]) {
    Type\instance_of(PaddleEvents::class)->coerce($container->get(PaddleEvents::class))->receive([
        'event_id' => $arguments[2],
        'event_type' => $arguments[3],
        'occurred_at' => $now->format(\DATE_ATOM),
        'data' => [
            'id' => 'sub_' . $arguments[4],
            'status' => 'active',
            'custom_data' => ['organisation_id' => $arguments[4], 'plan' => 'solo'],
            'billing_cycle' => ['interval' => 'month', 'frequency' => 1],
            'current_billing_period' => ['starts_at' => $now->format(\DATE_ATOM), 'ends_at' => $now->modify('+1 month')->format(\DATE_ATOM)],
        ],
    ]);
    IO\write('started');

    exit(0);
}

[, , $event, $adjustment, $action, $transaction] = $arguments;
$totals = ['subtotal' => '8000', 'tax' => '2000', 'total' => '10000', 'grand_total' => '10000'];
$container->set(PaddleApi::class, new PaddleApi(
    new MockHttpClient(static fn (): MockResponse => new MockResponse(Json\encode(['data' => ['id' => $transaction, 'status' => 'completed', 'subscription_id' => null, 'currency_code' => 'GBP', 'custom_data' => ['credits' => 1000], 'details' => ['totals' => $totals]]]))),
    $entityManager,
    Type\instance_of(PaddleSubscriptions::class)->coerce($container->get(PaddleSubscriptions::class)),
    Type\instance_of(PaddleInvoices::class)->coerce($container->get(PaddleInvoices::class)),
    new NativeClock('UTC'),
    'https://paddle.test',
    'test-key',
));

try {
    Type\instance_of(PaddleEvents::class)->coerce($container->get(PaddleEvents::class))->receive([
        'event_id' => $event,
        'event_type' => 'adjustment.updated',
        'occurred_at' => $now->format(\DATE_ATOM),
        'data' => ['id' => $adjustment, 'action' => $action, 'status' => 'approved', 'type' => 'full', 'transaction_id' => $transaction, 'currency_code' => 'GBP', 'items' => [], 'totals' => [...$totals, 'currency_code' => 'GBP']],
    ]);
    IO\write('applied');
} catch (Throwable $stopped) {
    IO\write($stopped::class);
}
