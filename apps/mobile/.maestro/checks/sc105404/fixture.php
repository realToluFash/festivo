<?php
// sc-105404 retest data: run as `docker compose exec -T api php -- <eventId> <ownerId> < fixture.php`.
// Starter, Main and Dessert; Table 1 (five guests with flags), Table 3 (one guest, to be dished), Table 2 (two plain guests).
declare(strict_types=1);

use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestNeed;
use App\Entity\MealAnswer;
use App\Entity\MenuCourse;
use App\Entity\MenuDish;
use App\Entity\MenuDishChoice;
use App\Entity\MenuDishVariant;
use App\Entity\SeatAssignment;
use App\Entity\SeatingPlan;
use App\Entity\SeatingSection;
use App\Entity\SeatingTable;
use App\Entity\User;
use App\Enum\GuestReply;
use App\Enum\GuestReplySource;
use App\Enum\MealAnswerKind;
use App\Enum\NeedKind;
use App\Enum\SectionColour;
use App\Enum\TableShape;
use App\Locale\NameNormaliser;
use Symfony\Component\Dotenv\Dotenv;
use Symfony\Component\Uid\Uuid;

require getcwd() . '/vendor/autoload.php';
(new Dotenv())->bootEnv(getcwd() . '/.env');
$kernel = new App\Kernel($_SERVER['APP_ENV'], (bool) $_SERVER['APP_DEBUG']);
$kernel->boot();
$em = $kernel->getContainer()->get('doctrine')->getManager();

[$eventId, $ownerId] = [$argv[1], $argv[2]];
$event = $em->find(Event::class, Uuid::fromString($eventId)) ?? throw new RuntimeException('no event');
$owner = $em->find(User::class, Uuid::fromString($ownerId)) ?? throw new RuntimeException('no owner');
$out = ['courses' => [], 'dishes' => [], 'guests' => [], 'tables' => []];

$starter = new MenuCourse($event, 'Starter', null, 0);
$starter->listOwnItems(['Bread']);
$main = new MenuCourse($event, 'Main', null, 1);
$main->listOwnItems(['Jollof rice', 'Plantain']);
$main->setSkippable(true);
$dessert = new MenuCourse($event, 'Dessert', null, 2);
$dessert->listOwnItems([]);
foreach ([$starter, $main, $dessert] as $c) { $em->persist($c); }

$pepper = new MenuDish($starter, null, 'Pepper soup', null, ['fish'], [], 0);
$salad = new MenuDish($starter, null, 'Garden salad', null, [], ['vegan', 'vegetarian'], 1);
$puff = new MenuDish($starter, null, 'Puff-puff', null, ['gluten', 'eggs'], ['vegetarian'], 2);

$fish = new MenuDish($main, null, 'Grilled fish', null, ['fish'], [], 0);
$groundnut = new MenuDish($main, null, 'Groundnut soup', null, ['peanuts'], [], 1);
$coconut = new MenuDish($main, null, 'Coconut rice', null, [], [], 2);
$beef = new MenuDishVariant($coconut, 'Beef', false, [], ['halal'], null, 0);
$chicken = new MenuDishVariant($coconut, 'Chicken', false, ['celery'], [], null, 1);
$side = new MenuDishChoice($coconut, 'Side', 1, true, 0);
$coconut->listItems([['kind' => 'fixed', 'name' => 'Coconut rice'], ['kind' => 'variants'], ['kind' => 'choice', 'choiceId' => $side->getId()->toRfc4122()]]);
$curry = new MenuDish($main, null, 'Goat curry', null, null, [], 3);
$stew = new MenuDish($main, null, 'Vegetable stew', null, [], ['vegan', 'vegetarian'], 4);

$chinchin = new MenuDish($dessert, null, 'Chin chin', null, ['gluten', 'milk'], ['vegetarian'], 0);
$fruit = new MenuDish($dessert, null, 'Fruit salad', null, [], ['vegan', 'vegetarian'], 1);
foreach ([$pepper, $salad, $puff, $fish, $groundnut, $coconut, $beef, $chicken, $side, $curry, $stew, $chinchin, $fruit] as $r) { $em->persist($r); }

$plan = new SeatingPlan($event, null, 2000, 2000, null);
$section = new SeatingSection($plan, 'Section A', NameNormaliser::key('Section A'), SectionColour::Blue, null);
$em->persist($plan);
$em->persist($section);
$tables = [];
foreach (['Table 1', 'Table 2', 'Table 3'] as $i => $name) {
    $t = new SeatingTable($plan, $name, NameNormaliser::key($name), TableShape::Round, 100 + 300 * $i, 100, null);
    $t->setSection($section);
    $em->persist($t);
    $tables[$name] = $t;
}

$n = 0;
$seat = function (string $name, string $table, int $no) use ($event, $owner, $em, $tables, &$n): Guest {
    $g = Guest::listed($event, $name, NameNormaliser::key($name), null, null, $owner, 'link-' . bin2hex(random_bytes(8)), 'Q' . strtoupper(bin2hex(random_bytes(3))) . $n++);
    $g->reply(GuestReply::Coming, new DateTimeImmutable(), GuestReplySource::Host);
    $em->persist($g);
    $em->persist(new SeatAssignment($g, $tables[$table], $no));
    return $g;
};
$pick = function (Guest $g, MenuCourse $c, ?MenuDish $d, ?MenuDishVariant $v = null) use ($em): void {
    $em->persist(new MealAnswer($g, $c, null === $d ? MealAnswerKind::Skipped : MealAnswerKind::Chosen, $d, $v, [], []));
};
$needs = function (Guest $g, array $allergens, array $diets = [], ?string $otherAllergy = null) use ($em): void {
    foreach ($allergens as $a) { $em->persist(new GuestNeed($g, NeedKind::Allergen, $a)); }
    foreach ($diets as $d) { $em->persist(new GuestNeed($g, NeedKind::Diet, $d)); }
    if (null !== $otherAllergy) { $em->persist(new GuestNeed($g, NeedKind::Allergen, 'other')); $g->setOther(NeedKind::Allergen, $otherAllergy); }
};

$people = [
    'Adaeze Obi' => ['Table 1', 1, [$salad, $fish, $fruit], [['peanuts'], []]],
    'Bola Ade' => ['Table 1', 2, [$salad, $fish, $fruit], [[], ['vegan'], 'kiwi']],
    'Chidi Eze' => ['Table 1', 3, [$pepper, $fish, $chinchin], [['peanuts', 'celery'], []]],
    'Dayo Ola' => ['Table 1', 4, [$puff, $fish, $chinchin], [[], []]],
    'Ese Ugo' => ['Table 1', 5, [$puff, null, $fruit], [[], []]],
    'Funmilayo Adeyemi-Okonkwo' => ['Table 2', 1, [$salad, $curry, $fruit], [[], []]],
    'Gbenga Ibe' => ['Table 2', 2, [$puff, $fish, $chinchin], [[], []]],
    'Hauwa Musa' => ['Table 3', 1, [$pepper, $fish, $fruit], [[], []]],
];
foreach ($people as $name => [$table, $no, $dishes, $n2]) {
    $g = $seat($name, $table, $no);
    $pick($g, $starter, $dishes[0]);
    $pick($g, $main, $dishes[1]);
    $pick($g, $dessert, $dishes[2]);
    $needs($g, $n2[0], $n2[1], $n2[2] ?? null);
    $out['guests'][$name] = $g->getId()->toRfc4122();
}
$event->makeLive(new DateTimeImmutable('-1 hour'));
$em->flush();

foreach (['starter' => $starter, 'main' => $main, 'dessert' => $dessert] as $k => $c) { $out['courses'][$k] = $c->getId()->toRfc4122(); }
foreach (compact('pepper', 'salad', 'puff', 'fish', 'groundnut', 'coconut', 'curry', 'stew', 'chinchin', 'fruit', 'beef', 'chicken') as $k => $d) { $out['dishes'][$k] = $d->getId()->toRfc4122(); }
foreach ($tables as $k => $t) { $out['tables'][$k] = 'table:' . $t->getId()->toRfc4122(); }
echo json_encode($out, JSON_PRETTY_PRINT), "\n";
