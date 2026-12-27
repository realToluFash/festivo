<?php
// Modes: setup <eventId>, people <eventId> <shiftId> <staffId>...
declare(strict_types=1);

use App\Entity\Event;
use App\Entity\Membership;
use App\Entity\MenuCourse;
use App\Entity\Role;
use App\Entity\SeatingPlan;
use App\Entity\SeatingSection;
use App\Entity\ShiftAttendance;
use App\Entity\StaffShift;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Enum\SectionColour;
use App\Locale\NameNormaliser;
use Symfony\Component\Dotenv\Dotenv;
use Symfony\Component\Uid\Uuid;

require getcwd() . '/vendor/autoload.php';
(new Dotenv())->bootEnv(getcwd() . '/.env');
$kernel = new App\Kernel($_SERVER['APP_ENV'], (bool) $_SERVER['APP_DEBUG']);
$kernel->boot();
$em = $kernel->getContainer()->get('doctrine')->getManager();

[$mode, $eventId] = [$argv[1], $argv[2]];
$event = $em->find(Event::class, Uuid::fromString($eventId)) ?? throw new RuntimeException('no event');
$out = [];

if ('setup' === $mode) {
    $plan = new SeatingPlan($event, null, 2000, 2000, null);
    $em->persist($plan);
    foreach (['Section A' => SectionColour::Blue, 'Section B' => SectionColour::Teal, 'Section C' => SectionColour::Rose] as $name => $colour) {
        $section = new SeatingSection($plan, $name, NameNormaliser::key($name), $colour, null);
        $em->persist($section);
        $out['sections'][$name] = $section->getId()->toRfc4122();
    }
    $main = new MenuCourse($event, 'Main', null, 0);
    $main->listOwnItems(['Suya', 'Chips']);
    $em->persist($main);
    $out['course'] = $main->getId()->toRfc4122();
    $event->makeLive(new DateTimeImmutable('-1 hour'));
} elseif ('people' === $mode) {
    $shift = $em->find(StaffShift::class, Uuid::fromString($argv[3])) ?? throw new RuntimeException('no shift');
    $org = $event->getOrganisation();
    $admin = $em->getRepository(Role::class)->findOneBy(['organisation' => $org, 'seededAs' => SeededRole::Admin]) ?? throw new RuntimeException('no administrator role');
    foreach (array_slice($argv, 4) as $staffId) {
        $entry = $em->find(StaffMember::class, Uuid::fromString($staffId)) ?? throw new RuntimeException('no staff ' . $staffId);
        $user = new User($entry->getFullName());
        $em->persist($user);
        $em->persist(new Membership($org, $user, $admin, MembershipStatus::Active, new DateTimeImmutable()));
        $entry->linkAccount($user);
        $attendance = new ShiftAttendance($shift, $entry);
        $attendance->clockIn(new DateTimeImmutable('-15 minutes'));
        $em->persist($attendance);
        $out['accounts'][$staffId] = $user->getId()->toRfc4122();
    }
} else {
    throw new RuntimeException('mode is setup or people');
}

$em->flush();
echo json_encode($out, JSON_PRETTY_PRINT), "\n";
