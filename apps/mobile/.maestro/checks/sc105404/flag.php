<?php
// Adds an allergen to a guest: `docker compose exec -T api php -- <guestId> <code> < flag.php`.
use App\Entity\Guest; use App\Entity\GuestNeed; use App\Enum\NeedKind; use Symfony\Component\Dotenv\Dotenv; use Symfony\Component\Uid\Uuid;
require getcwd() . '/vendor/autoload.php';
(new Dotenv())->bootEnv(getcwd() . '/.env');
$k = new App\Kernel($_SERVER['APP_ENV'], (bool) $_SERVER['APP_DEBUG']); $k->boot();
$em = $k->getContainer()->get('doctrine')->getManager();
$g = $em->find(Guest::class, Uuid::fromString($argv[1]));
$em->persist(new GuestNeed($g, NeedKind::Allergen, $argv[2]));
$g->needsChanged(new DateTimeImmutable(), false);
$em->flush();
echo "ok\n";
