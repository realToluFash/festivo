<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use App\Domain\Seating\FloorGeometry;
use App\Domain\Seating\Print\Model\Bands;
use App\Domain\Seating\Print\Model\Box;
use App\Domain\Seating\Print\Model\Chip;
use App\Domain\Seating\Print\Model\FeatureMark;
use App\Domain\Seating\Print\Model\Frame;
use App\Domain\Seating\Print\Model\Key;
use App\Domain\Seating\Print\Model\KeyRow;
use App\Domain\Seating\Print\Model\Label;
use App\Domain\Seating\Print\Model\Masthead;
use App\Domain\Seating\Print\Model\PartCell;
use App\Domain\Seating\Print\Model\PartPage;
use App\Domain\Seating\Print\Model\PlanItem;
use App\Domain\Seating\Print\Model\Point;
use App\Domain\Seating\Print\Model\Ref;
use App\Domain\Seating\Print\Model\Segment;
use App\Domain\Seating\Print\Model\Sheet;
use App\Domain\Seating\Print\Model\Solid;
use App\Domain\Seating\Print\Model\Wording;
use App\Entity\Event;
use App\Entity\SeatingFeature;
use App\Entity\SeatingRow;
use App\Entity\SeatingSeat;
use App\Entity\SeatingSection;
use App\Entity\SeatingTable;
use App\Enum\ErrorCode;
use App\Enum\FeatureShape;
use App\Enum\Paper;
use App\Enum\RoomFeatureKind;
use App\Enum\TableShape;
use App\Http\Exception\ApiException;
use App\Pdf\Deadline;
use App\Repository\SeatAssignmentRepository;
use App\Repository\SeatingFeatureRepository;
use App\Repository\SeatingPlanRepository;
use App\Repository\SeatingRowRepository;
use App\Repository\SeatingSeatRepository;
use App\Repository\SeatingSectionRepository;
use App\Repository\SeatingTableRepository;
use Closure;
use Psl\Dict;
use Psl\Html;
use Psl\Iter;
use Psl\Math;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

final readonly class FloorPlanPaper
{
    private const int CHAIR_CM = 44;

    private const float CHAIR_RIM_MM = 0.3;

    private const float KEY_MM = 3.2;

    private const int BESIDE_GAP_CM = 6;

    private const int BESIDE_HALF_CM = 14;

    private const int ROW_GAP_CM = 22;

    /** The demo's .sp-walls stroke, 3 pt, the heaviest line on the plan. */
    public const float WALL_PT = 3.0;

    private const float PT_MM = 25.4 / 72;

    /** The demo's FloorSheet, in points from the paper's edges: its sides, head and foot, then the room's top and what stays free under it; the foot's 20 is the page's own margin. */
    private const int SIDE_PT = 36;

    private const int HEAD_PT = 30;

    private const int ROOM_TOP_PT = 92;

    private const int UNDER_ROOM_PT = 108;

    private const float HEAD_LINE_PT = 16.8;

    private const float TITLE_LINE_PT = 24.0;

    private const int TITLE_PT = 20;

    private const float LEGEND_LINE_PT = 15.6;

    /** The demo sets the legend, the scale and the foot at 12 pt, and the legend and foot at 1.3 lines. */
    private const int LEGEND_TYPE_PT = 12;

    private const float FOOT_LINE_PT = 15.6;

    private const float LEGEND_BOTTOM_PT = 24.0;

    private const int LEGEND_LINES_HELD = 2;

    private const float LABEL_GAP_MM = 1.6;

    private const float LABEL_SPAN_MM = 600.0;

    /** The demo's paperFloor sets a table's name, count and section at 12 pt. */
    private const float LABEL_PT = 12.0;

    private const int SCALE_CM = 500;

    /** @var list<string> a section's outline, in millimetres of dash and gap, by the order the sections were added; the plan's own outline has none */
    private const array DASHES = ['', '1.8 1', '0.5 0.8', '3 0.8 0.5 0.8'];

    private const string CROSS = '<svg class="cross" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><title>%s</title><path d="M2.5 2.5L7.5 7.5M7.5 2.5L2.5 7.5" stroke="#000" stroke-width="1.4" fill="none"/></svg>';

    private const string STYLE = InstrumentSans::CSS . <<<'CSS'
        @page { size: %1$s; margin: 30pt 36pt 20pt; @bottom-right { content: none; } }
        html { font-size: 9pt; color: #000; background: #fff; }
        body { margin: 0; }
        .head { position: relative; padding-bottom: 10pt; margin-bottom: 8pt; border-bottom: 1.5pt solid #000; }
        h1 { font-size: 20pt; font-weight: 700; line-height: 1.2; letter-spacing: -0.01em; margin: 0; }
        .head p { margin: 0; font-size: 12pt; font-weight: 500; line-height: 1.4; color: #333; overflow-wrap: anywhere; }
        .head .as-of { position: absolute; right: 0; bottom: 10pt; white-space: nowrap; }
        .head p, .foot { font-kerning: none; font-variant-ligatures: none; }
        .room { position: absolute; border: 3pt solid #000; box-sizing: content-box; }
        .item { position: absolute; box-sizing: border-box; }
        .outline { position: absolute; }
        .chair { position: absolute; box-sizing: border-box; border-radius: 50%%; border: 0.3mm solid #000; background: #fff; text-align: center; line-height: 1; overflow: hidden; }
        .chair.taken, .key.taken { background: #000; }
        .chair.held, .key.held { background: linear-gradient(90deg, #000 50%%, #fff 50%%); }
        .cross { display: block; width: 100%%; height: 100%%; }
        .legend .dash { display: inline-block; width: 8mm; height: 2mm; vertical-align: middle; margin-right: 1.5mm; }
        .scale { position: absolute; margin: 0; font-size: 12pt; font-weight: 600; line-height: 5pt; white-space: nowrap; }
        .scale i { display: inline-block; height: 5pt; background: #000; vertical-align: top; margin-right: 6pt; }
        .foot { position: absolute; left: 0; right: 0; bottom: 0; display: flex; align-items: flex-end; gap: 12pt; font-size: 12pt; font-weight: 500; line-height: 1.3; color: #333; }
        .foot .file { flex: 1; min-width: 0; overflow-wrap: anywhere; }
        .foot .number { white-space: nowrap; }
        .label.beside { text-align: left; }
        .label { position: absolute; text-align: center; line-height: 1.15; font-size: 12pt; font-weight: 500; white-space: nowrap; }
        .label b { font-weight: 600; }
        .label b, .label > span { background: #fff; }
        .legend { position: absolute; left: 0; right: 0; font-size: 12pt; font-weight: 500; line-height: 1.3; }
        .legend .sections { margin-top: 4pt; }
        .legend ul { list-style: none; margin: 0; padding: 0; }
        .legend li { display: inline-block; margin-right: 6mm; }
        .key { display: inline-block; width: %2$smm; height: %2$smm; border-radius: 50%%; border: 0.3mm solid #000; background: #fff; vertical-align: middle; margin-right: 1.5mm; box-sizing: border-box; }
        CSS;

    private const string MARKS_STYLE = <<<'CSS'
        .marks { position: absolute; background-size: 100% 100%; background-repeat: no-repeat; }
        .marked .label b, .marked .label > span { padding: 0 3pt; }
        .space { position: absolute; box-sizing: border-box; border: 0.3mm solid transparent; border-radius: 17.5%; background: #fff; background-origin: border-box; background-size: 100% 100%; background-repeat: no-repeat; }
        .space.taken { background: #000; border-color: #000; }
        .space img { position: absolute; left: 12.5%; top: 12.5%; width: 75%; height: 75%; }
        .key.space { position: static; border-radius: 17.5%; border-color: transparent; background-origin: border-box, padding-box; background-size: 100% 100%, 75% 75%; background-position: 0 0, center; background-repeat: no-repeat; }
        .chip { position: absolute; box-sizing: border-box; background: #fff; border: 0.75pt solid #000; border-radius: 3pt; font-size: 12pt; font-weight: 600; line-height: 13pt; padding-top: 1.5pt; text-align: center; white-space: nowrap; }
        .chip.exit { text-align: left; padding-left: 4pt; }
        .chip img { width: 13pt; height: 13pt; vertical-align: -2pt; margin-right: 4pt; }
        CSS;

    private const string PARTS_STYLE = <<<'CSS'
        @page wide { size: %1$s landscape; }
        @page tall { size: %1$s portrait; }
        .sheet { position: relative; break-after: page; }
        .sheet:last-child { break-after: auto; }
        .clip { position: absolute; overflow: hidden; }
        .room.bare { border: 0; }
        .grey { position: absolute; left: 0; top: 0; right: 0; bottom: 0; opacity: 0.38; }
        .tag { position: absolute; box-sizing: border-box; background: #000; color: #fff; font-size: 12pt; font-weight: 700; line-height: 17pt; padding-left: 5pt; border-radius: 2pt; white-space: nowrap; }
        CSS;

    private const string EXIT_SIGN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="2" fill="#000"/><g fill="none" stroke="#fff" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 3.5v9h3"/><path d="M6 5.6 4.6 9l2.4 1.4-.8 3.2M6 5.6l2.6 1.8 1.6-.6M4.6 9 2.4 9.6"/></g><circle cx="6.5" cy="3.6" r="1.4" fill="#fff"/></svg>';

    private const string WHEELCHAIR = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><g fill="none" stroke="%1$s" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4.6v5h4.4l1.6 4M7 7h3.6"/><path d="M5 7.6a4 4 0 1 0 5.6 4.6"/></g><circle cx="7" cy="2.4" r="1.5" fill="%1$s"/></svg>';

    private const float PT = 72 / 25.4;

    /** How far the names may reach below the room's bottom wall: short of the legend, which starts 3.4 mm below it. */
    private const float BELOW_PT = 6.0;

    private const float BLEED_PT = 30.0;

    /** Beside a key the legend keeps to the plan's side, this far from the paper's right edge, or further for a wide key. */
    private const float KEY_LEGEND_NARROW = 320.0;

    private const float KEY_LEGEND_WIDE = 400.0;

    private const string KEY_STYLE = <<<'CSS'
        .ref { position: absolute; text-align: center; white-space: nowrap; font-weight: 600; }
        .ref.off { background: #fff; }
        .key-at { position: absolute; }
        .item-key { width: 100%; border-collapse: collapse; border-spacing: 0; table-layout: fixed; }
        .item-key caption { caption-side: top; text-align: left; white-space: nowrap; line-height: 0; font-size: 9pt; font-weight: 700; }
        .item-key th, .item-key td { padding: 0; line-height: 0; white-space: nowrap; vertical-align: top; text-align: left; font-weight: 500; }
        .item-key thead th { color: #333; font-size: 7pt; }
        .item-key th[scope="row"], .item-key .r { font-weight: 700; }
        .item-key .r, .item-key .c { text-align: right; }
        .item-key .c { font-variant-numeric: tabular-nums; }
        .item-key .n > span { display: block; }
        .item-key .n { padding-left: 3pt; }
        CSS;

    public function __construct(
        private SeatingPlanRepository $planRepository,
        private SeatingTableRepository $tableRepository,
        private SeatingRowRepository $rowRepository,
        private SeatingSeatRepository $seatRepository,
        private SeatingSectionRepository $sectionRepository,
        private SeatAssignmentRepository $assignmentRepository,
        private SeatingFeatureRepository $featureRepository,
        private TranslatorInterface $translator,
    ) {
    }

    /**
     * @param Closure(): array<string, Masthead> $widest   every language's head and foot at their longest, which a plan in parts is fitted to (sc-144352)
     * @param ?Closure(int, int): string         $pageFile on a plan in parts as images, each page's own file's name by its number and the count (sc-124567)
     * @param ?Deadline                          $deadline checked at every step of the searches for a scale, a key and parts, which a crowded plan can keep at for longer than the request has (sc-144347)
     */
    public function html(Event $event, Paper $paper, string $locale, string $title, string $line, string $made, string $file, Closure $widest, ?Closure $pageFile = null, ?Deadline $deadline = null): string
    {
        $plan = $this->planRepository->findOneForEvent($event);

        if (null === $plan) {
            return '';
        }

        $sections = [];
        foreach ($this->sectionRepository->findInPlan($plan) as $index => $section) {
            $sections[$section->getId()->toRfc4122()] = ['name' => $section->getName(), 'dash' => self::DASHES[1 + $index % (Iter\count(self::DASHES) - 1)]];
        }

        $taken = [];
        foreach ($this->assignmentRepository->findInPlan($plan) as $assignment) {
            $taken[$assignment->getPlaceId()->toRfc4122()][$assignment->getSeat()] = null === $assignment->getGuest()->getFullName() ? 'held' : 'taken';
        }

        $features = $this->featureRepository->findInPlan($plan);
        $tables = $this->tableRepository->findInPlan($plan);
        $hasSpaces = Iter\any($tables, static fn (SeatingTable $table): bool => [] !== $table->getWheelchairSpaces());
        $marked = [] !== $features || $hasSpaces;

        $items = [];
        $labels = [];
        $solids = [];
        $spaces = Vec\flat_map($tables, self::spacesOf(...));
        $drawOf = [];
        $solidOf = [];
        $spacedIds = Dict\from_keys(Vec\map(Vec\filter($tables, static fn (SeatingTable $table): bool => [] !== $table->getWheelchairSpaces()), static fn (SeatingTable $table): string => $table->getId()->toRfc4122()), static fn (string $id): bool => true);
        foreach ($tables as $table) {
            $claimed = $taken[$table->getId()->toRfc4122()] ?? [];
            $drawOf[$table->getId()->toRfc4122()] = $this->table($table->getName(), $table->getSection()?->getName(), $table->getShape(), $table->getSeats(), $table->getEndSeats(), $table->getWidthCm(), $table->getLengthCm(), $table->getRotation(), $table->getXCm(), $table->getYCm(), $table->getUnusableSeats(), $claimed, $locale, $this->dashOf($table->getSection(), $sections), $table->getWheelchairSpaces());
            $items[] = $drawOf[$table->getId()->toRfc4122()];
            [$reach, $halfL] = FloorGeometry::extent($table->getShape(), $table->getWidthCm(), $table->getLengthCm(), $table->getEndSeats());
            $below = $table->getShape()->isRound() ? $halfL : $this->reach(2 * $reach, 2 * $halfL, $table->getRotation());
            $labels[] = self::labelOf($table->getXCm(), $table->getYCm() + $below, $table->getName() . ' ' . $this->countOf($table->getSeats(), $table->getUnusableSeats(), $claimed, $locale), $table->getSection()?->getName(), false, self::LABEL_GAP_MM * self::PT);
            $solidOf[$table->getId()->toRfc4122()] = $table->getShape()->isRound() ? Solid::round($table->getXCm(), $table->getYCm(), $reach) : self::solidOf(FloorGeometry::bounds($table));
            $solids[] = $solidOf[$table->getId()->toRfc4122()];
        }
        $rows = $this->rowRepository->findInPlan($plan);
        foreach ($rows as $row) {
            $claimed = $taken[$row->getId()->toRfc4122()] ?? [];
            $drawOf[$row->getId()->toRfc4122()] = $this->row($row->getLabel(), $row->getSection()?->getName(), $row->getSeats(), $row->getSpacingCm(), $row->getRotation(), $row->getXCm(), $row->getYCm(), $row->getUnusableSeats(), $claimed, $locale);
            $items[] = $drawOf[$row->getId()->toRfc4122()];
            $labels[] = self::labelOf($row->getXCm(), $row->getYCm() + $this->reach($row->getSpacingCm() * $row->getSeats(), self::CHAIR_CM, $row->getRotation()) + self::ROW_GAP_CM, $this->word('row_name', $locale, ['label' => $row->getLabel()]) . ' ' . $this->countOf($row->getSeats(), $row->getUnusableSeats(), $claimed, $locale), $row->getSection()?->getName(), false);
            $solidOf[$row->getId()->toRfc4122()] = self::solidOf(FloorGeometry::bounds($row));
            $solids[] = $solidOf[$row->getId()->toRfc4122()];
        }
        $seats = $this->seatRepository->findInPlan($plan);
        foreach ($seats as $seat) {
            $drawOf[$seat->getId()->toRfc4122()] = $this->single($seat->getName(), $seat->getSection()?->getName(), $seat->getXCm(), $seat->getYCm(), $seat->isUnusable(), $taken[$seat->getId()->toRfc4122()][1] ?? null, $locale);
            $items[] = $drawOf[$seat->getId()->toRfc4122()];
            $labels[] = self::besideOf($seat->getXCm(), $seat->getYCm(), $seat->getName(), $seat->getSection()?->getName());
            $solidOf[$seat->getId()->toRfc4122()] = self::solidOf(FloorGeometry::bounds($seat));
            $solids[] = $solidOf[$seat->getId()->toRfc4122()];
        }
        $inOrderIn = fn (string $language): array => [
            ...Vec\map(FloorGeometry::inReadingOrder($tables), function (SeatingTable $table) use ($taken, $language): PlanItem {
                $claimed = $taken[$table->getId()->toRfc4122()] ?? [];

                return new PlanItem($table->getId()->toRfc4122(), $table->getShape(), $table->getName(), $table->getName(), $table->getSection()?->getId()->toRfc4122(), $table->getXCm(), $table->getYCm(), $table->getRotation(), $table->getWidthCm(), $table->getLengthCm(), Vec\map(FloorGeometry::chairs($table->getShape(), $table->getSeats(), $table->getEndSeats(), $table->getWidthCm(), $table->getLengthCm()), static fn (array $at): Point => new Point($at[0], $at[1])), $this->countOf($table->getSeats(), $table->getUnusableSeats(), $claimed, $language));
            }),
            ...Vec\map(FloorGeometry::inReadingOrder($rows), fn (SeatingRow $row): PlanItem => $this->rowItem($row, $taken[$row->getId()->toRfc4122()] ?? [], $language)),
            ...Vec\map(FloorGeometry::inReadingOrder($seats), function (SeatingSeat $seat) use ($taken, $language): PlanItem {
                $claimed = $taken[$seat->getId()->toRfc4122()] ?? [];

                return new PlanItem($seat->getId()->toRfc4122(), null, $seat->getName(), $seat->getName(), $seat->getSection()?->getId()->toRfc4122(), $seat->getXCm(), $seat->getYCm(), 0, 0, 0, [new Point(0.0, 0.0)], $this->countOf(1, $seat->isUnusable() ? [1] : [], $claimed, $language));
            }),
        ];
        $inOrder = $inOrderIn($locale);

        $landscape = $plan->getWidthCm() >= $plan->getLengthCm();
        [$sheetW, $sheetH] = $paper->millimetres();
        [$sheetW, $sheetH] = $landscape ? [$sheetH, $sheetW] : [$sheetW, $sheetH];
        $across = $sheetW - 2 * self::SIDE_PT * self::PT_MM;
        $proposed = $this->word('proposed_print', $locale);
        $top = self::headTop($title, $line, $made, $across);
        $statesIn = fn (string $language): array => Vec\map([...['taken', 'held', 'empty', 'unusable'], ...($hasSpaces ? ['wheelchair_space'] : [])], fn (string $state): string => $this->word($state, $language));
        $states = $statesIn($locale);
        $legendSections = Vec\map(Vec\values($sections), static fn (array $section): string => $section['name']);
        $page = $this->word('page', $locale, ['n' => 1, 'm' => 1]);
        $footLines = LineBreaks::count($file, $across - self::set($page) - 12 * self::PT_MM, self::set(...));
        $legendBottom = self::LEGEND_BOTTOM_PT + self::FOOT_LINE_PT * ($footLines - 1);
        $under = self::under(self::legendLines($states, $legendSections, $proposed, $across), $footLines);
        $scale = Math\minva($across / Math\maxva(1, $plan->getWidthCm()), ($sheetH - ($top + $under) * self::PT_MM) / Math\maxva(1, $plan->getLengthCm()));
        $chips = [];
        $namedIn = fn (string $language): array => Vec\map($features, fn (SeatingFeature $feature): array => $this->named($feature, $language));
        $marksOf = static fn (array $named): Closure => static fn (float $pt): array => Vec\map_with_key($features, static fn (int $i, SeatingFeature $feature): FeatureMark => FeatureMark::fromCm($feature->getKind(), $named[$i], $feature->getShape(), $feature->getXCm(), $feature->getYCm(), $feature->getWidthCm(), $feature->getLengthCm(), $feature->getRotation(), $pt));
        $named = $namedIn($locale);
        $marksAt = $marksOf($named);

        $crowdedAt = static function (float $scale, float $paperW) use ($labels, $solids, $across, $plan, $top, $deadline): bool {
            $deadline?->check();
            $pt = $scale * self::PT;
            $ox = self::SIDE_PT + ($across - $plan->getWidthCm() * $scale) / 2 * self::PT;

            return KeyedSheet::crowded(
                Vec\map($labels, static fn (Label $label): Box => $label->box($pt)->moved($ox, $top)),
                Vec\map($solids, static fn (Solid $solid): Solid => $solid->scaled($pt)->moved($ox, $top)),
                $paperW,
            );
        };
        $overlapping = $crowdedAt($scale, \INF);

        if ($marked && !$overlapping) {
            $placeAt = static function (float $pt, Sheet $sheet) use ($marksAt, $labels, $solids, $spaces, $deadline): array {
                $deadline?->check();

                return new FeatureChips(
                    $marksAt($pt),
                    Vec\map($labels, static fn (Label $label): Box => $label->words($pt)),
                    Vec\map($solids, static fn (Solid $solid): Solid => $solid->scaled($pt)),
                    $sheet,
                    spaces: Vec\map($spaces, static fn (Box $space): Box => $space->scaled($pt)),
                )->place();
            };
            [$scale, $chips] = self::laidOut($placeAt, $plan->getWidthCm(), $plan->getLengthCm(), $scale, $sheetW, $across);
        }

        $roomLeft = ($across - $plan->getWidthCm() * $scale) / 2;
        $roomTop = ($top - self::HEAD_PT) * self::PT_MM;
        $paperW = $sheetW * self::PT;
        $keyed = null;
        $parts = null;

        if ($overlapping || $crowdedAt($scale, $paperW)) {
            $refs = ItemReferences::of($inOrder, $locale);
            $keyedUnder = self::under(self::legendLines($states, $legendSections, $proposed, ($paperW - self::SIDE_PT - self::KEY_LEGEND_WIDE) * self::PT_MM), $footLines);
            $paperH = $sheetH * self::PT;
            $scaleWide = 6 + InstrumentSans::width($this->word('scale', $locale), self::LEGEND_TYPE_PT) * PlanKey::BOLD;
            $memo = new ChipMemo();
            $chipsAt = static function (Frame $fit, array $marks, ?bool $nearOnly, float $higher = 0.0) use ($memo, $features, $marksAt, $solids, $spaces, $plan, $paperW, $paperH, $top, $keyedUnder, $scaleWide, $deadline): array {
                $deadline?->check();
                if ([] === $features) {
                    return [];
                }
                $roomH = $plan->getLengthCm() * $fit->s;
                $sheet = new Sheet($plan->getWidthCm() * $fit->s, $roomH, $fit->ox, $paperW, self::BELOW_PT, $fit->right());
                $scaleBar = new Box(0.0, $roomH + 9, self::SCALE_CM * $fit->s + $scaleWide, $roomH + 24);

                return new FeatureChips(
                    $marksAt($fit->s),
                    Vec\map($marks, static fn (Box $box): Box => $box->moved(-$fit->ox, -$fit->oy)),
                    Vec\map($solids, static fn (Solid $solid): Solid => $solid->scaled($fit->s)),
                    $sheet,
                    null === $nearOnly ? null : new Bands($top - $fit->oy - $higher, $paperH - $keyedUnder + Sheet::PRINTABLE - $fit->oy, [$scaleBar], $nearOnly),
                    $memo,
                    true,
                    Vec\map($spaces, static fn (Box $space): Box => $space->scaled($fit->s)),
                )->place();
            };
            $layout = new KeyedSheet($inOrder, $refs, $solids, $plan->getWidthCm(), $plan->getLengthCm(), $top, $keyedUnder, $chipsAt, $deadline);
            $sectionNames = Dict\map($sections, static fn (array $section): string => $section['name']);
            $keyIn = /** @param array<string, string> $refsIn */ fn (array $refsIn, string $language): Closure => /** @param list<PlanItem> $of */ function (array $of, float $px, float $w, float $h, float $from) use ($refsIn, $sectionNames, $language, $deadline): Key {
                $deadline?->check();

                return PlanKey::of($of, $refsIn, $px, $w, $h, $from, $sectionNames, $this->word('no_section', $language), $this->word('key_heading', $language), $language);
            };
            $keyAt = $keyIn($refs, $locale);
            $one = $layout->tryLayout(static fn (float $px): Key => $keyAt($inOrder, $px, $paperW, $paperH, $top), $paperW, $paperH);

            if (null === $one) {
                $acrossOf = static fn (float $w): float => $w * self::PT_MM - 2 * self::SIDE_PT * self::PT_MM;
                $heads = $widest();
                $partNameIn = fn (string $language): Closure => fn (string $letter): string => $this->word('part_name', $language, ['letter' => $letter]);
                $wordings = [];
                $topsAt = [];
                $undersAt = [];
                $overviewTops = [];
                $overviewUnders = [];
                $scaleWides = [];
                $namings = [$named];
                foreach ([$locale, ...Vec\filter(Vec\keys($heads), static fn (string $other): bool => $other !== $locale)] as $language) {
                    $head = $heads[$language];
                    $itemsThere = $language === $locale ? $inOrder : $inOrderIn($language);
                    $wordRefs = $language === $locale ? $refs : ItemReferences::of($itemsThere, $language);
                    $namedThere = $namedIn($language);
                    $wordings[] = new Wording($itemsThere, $wordRefs, $language === $locale ? $keyAt : $keyIn($wordRefs, $language), $partNameIn($language), $marksOf($namedThere)(1.0));
                    $scaleWides[] = 6 + InstrumentSans::width($this->word('scale', $language), self::LEGEND_TYPE_PT) * PlanKey::BOLD;
                    $partHeads = Vec\map(Vec\range(0, 8), fn (int $at): string => $this->word('part_head', $language, ['document' => $head->title, 'part' => $this->word('part_name', $language, ['letter' => PartedSheet::letter($at)])]));
                    $topsAt[] = static fn (float $w): float => Math\maxva(0.0, ...Vec\map($partHeads, static fn (string $heading): float => self::headTop($heading, $head->line, $head->made, $acrossOf($w))));
                    $statesThere = $statesIn($language);
                    $proposedThere = $this->word('proposed_print', $language);
                    $footThere = LineBreaks::count($head->file, $across - self::set($this->word('page', $language, ['n' => 1, 'm' => 1])) - 12 * self::PT_MM, self::set(...));
                    $undersAt[] = static fn (float $w): float => self::under(self::legendLines($statesThere, $legendSections, $proposedThere, ($w - self::SIDE_PT - self::KEY_LEGEND_WIDE) * self::PT_MM), $footThere);
                    $overviewTops[] = self::headTop($this->word('overview_head', $language, ['document' => $head->title]), $head->line, $head->made, $across);
                    $overviewUnders[] = self::under(self::legendLines($statesThere, $legendSections, $proposedThere, $across), $footThere);
                    if (!Iter\contains($namings, $namedThere)) {
                        $namings[] = $namedThere;
                    }
                }
                $parted = new PartedSheet(
                    $wordings,
                    $solidOf,
                    $plan->getWidthCm(),
                    $plan->getLengthCm(),
                    self::most(...$topsAt),
                    self::most(...$undersAt),
                    Dict\from_entries(Vec\map($tables, static fn (SeatingTable $table): array => [$table->getId()->toRfc4122(), self::spacesOf($table)])),
                    static fn (float $s): float => self::SCALE_CM * $s + Math\maxva(0.0, ...$scaleWides),
                    $deadline,
                );
                [$short, $long] = $paper->millimetres();
                $parts = $parted->layout($short * self::PT, $long * self::PT) ?? throw new ApiException(ErrorCode::SeatingPlanTooDense, 'seating.plan_too_dense');
                $overviewTop = Math\maxva(0.0, ...$overviewTops);
                $scale = Math\minva($across / Math\maxva(1, $plan->getWidthCm()), ($sheetH - ($overviewTop + Math\maxva(0.0, ...$overviewUnders)) * self::PT_MM) / Math\maxva(1, $plan->getLengthCm()));
                $roomTop = ($overviewTop - self::HEAD_PT) * self::PT_MM;
                $chips = [];
                if ($marked) {
                    $placeWith = static fn (Closure $marksIn): Closure => static function (float $pt, Sheet $sheet) use ($marksIn, $solids, $spaces, $deadline): array {
                        $deadline?->check();

                        return new FeatureChips(
                            $marksIn($pt),
                            [],
                            Vec\map($solids, static fn (Solid $solid): Solid => $solid->scaled($pt)),
                            $sheet,
                            spaces: Vec\map($spaces, static fn (Box $space): Box => $space->scaled($pt)),
                        )->place();
                    };
                    [$scale, $chips] = self::laidOutInEvery(Vec\map($namings, static fn (array $naming): Closure => $placeWith($marksOf($naming))), $plan->getWidthCm(), $plan->getLengthCm(), $scale, $sheetW, $across)
                        ?? throw new ApiException(ErrorCode::SeatingPlanTooDense, 'seating.plan_too_dense');
                }
                $roomLeft = ($across - $plan->getWidthCm() * $scale) / 2;
            } else {
                [$fit, $chips, $placed, $planKey] = $one;
                $keyed = [$fit, $placed, $planKey];
                $scale = $fit->s / self::PT;
                $roomLeft = ($fit->ox - self::SIDE_PT) / self::PT;
                $roomTop = ($fit->oy - self::HEAD_PT) / self::PT;
            }
        }
        $room = 'left: ' . self::mm($roomLeft - self::WALL_PT * self::PT_MM) . 'mm; top: ' . self::mm($roomTop - self::WALL_PT * self::PT_MM) . 'mm; ' . self::size($plan->getWidthCm() * $scale, $plan->getLengthCm() * $scale);
        $bar = '<p class="scale" style="left: ' . self::mm($roomLeft) . 'mm; top: ' . self::mm($roomTop + $plan->getLengthCm() * $scale + 14 * self::PT_MM) . 'mm;"><i style="width: ' . self::mm(self::SCALE_CM * $scale) . 'mm"></i>' . self::text($this->word('scale', $locale)) . '</p>';
        $drawn = Str\join(Vec\map($items, static fn (callable $item): string => (string) $item($scale, null === $keyed && null === $parts)), '');
        $pt = $scale * self::PT;

        if (null !== $keyed) {
            [$fit, $placed] = $keyed;
            $drawn .= self::refLines($placed, $fit) . self::refs($placed, $fit);
        }

        if (null !== $parts) {
            $drawn .= self::partEdges($parts[0], $parts[1], $plan->getWidthCm() * $pt, $plan->getLengthCm() * $pt);
        }

        if ($marked) {
            $drawn = self::featureMarks($marksAt($pt), $plan->getWidthCm() * $pt, $plan->getLengthCm() * $pt)
                . $drawn
                . self::leaders($chips, $plan->getLengthCm() * $pt, self::SIDE_PT + $roomLeft * self::PT, $paperW)
                . $this->chips($chips, $locale);
        }

        $headOf = static fn (string $heading): string => '<header class="head"><div style="margin-right: ' . self::pt(InstrumentSans::medium($made, self::LEGEND_TYPE_PT) + 12) . 'pt;"><h1>' . self::text($heading) . '</h1><p>' . self::text($line) . '</p></div><p class="as-of">' . self::text($made) . '</p></header>';
        $key = fn (string $state): string => '<span class="key ' . $state . '">' . ('unusable' === $state ? $this->cross($locale) : '') . '</span>';
        $lines = Str\join(Vec\map(Vec\values($sections), static fn (array $section): string => '<li><svg class="dash" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 2"><title>' . self::e($section['name']) . '</title><line x1="0" y1="1" x2="8" y2="1" stroke="#000" stroke-width="0.35"' . ('' === $section['dash'] ? '' : ' stroke-dasharray="' . $section['dash'] . '"') . '/></svg>' . self::text($section['name']) . '</li>'), '');
        $legendOf = fn (?Key $planKey, bool $spaced, float $w, string $foot, int $n, int $m): string => '<footer class="legend" style="bottom: ' . self::pt($legendBottom) . 'pt;' . (null === $planKey ? '' : ' right: ' . self::pt($planKey->w + PlanKey::RIGHT + PlanKey::GAP <= self::KEY_LEGEND_NARROW ? self::KEY_LEGEND_NARROW - self::SIDE_PT : self::KEY_LEGEND_WIDE - self::SIDE_PT) . 'pt;') . '"><ul>'
            . Str\join(Vec\map(['taken', 'held', 'empty', 'unusable'], fn (string $state): string => '<li>' . $key($state) . self::text($this->word($state, $locale)) . '</li>'), '')
            . ($spaced ? '<li><span class="key space" style="' . self::drawn(SpaceEdge::svg(self::KEY_MM * self::PT), Str\format(self::WHEELCHAIR, '#000')) . '"></span>' . self::text($this->word('wheelchair_space', $locale)) . '</li>' : '')
            . '</ul><ul class="sections">' . $lines . '<li>' . self::text($proposed) . '</li></ul></footer>'
            . (null === $planKey ? '' : $this->keyTable($planKey, $w, $locale))
            . '<div class="foot"><span class="file">' . self::text($foot) . '</span><span class="number">' . self::text($this->word('page', $locale, ['n' => $n, 'm' => $m])) . '</span></div>';

        if (null !== $parts) {
            [$cols, $rows, $pages] = $parts;
            $m = 1 + Iter\count($pages);
            $footOf = static fn (int $n): string => null === $pageFile ? $file : $pageFile($n, $m);
            $partName = fn (string $letter): string => $this->word('part_name', $locale, ['letter' => $letter]);
            $cells = PartedSheet::cells($plan->getWidthCm(), $plan->getLengthCm(), $cols, $rows);
            $tags = PartedSheet::nameTags(new Frame($pt, 0.0, 0.0, $paperW, $sheetH * self::PT), $cells, Dict\from_keys(Vec\map($cells, static fn (PartCell $cell): string => $cell->letter), $partName), Vec\map($chips, static fn (Chip $chip): Box => $chip->box()), Vec\map($solids, static fn (Solid $solid): Solid => $solid->scaled($pt)));
            $drawn .= Str\join(Vec\map_with_key($tags, static fn (string $letter, Box $tag): string => '<span class="tag" style="left: ' . self::pt($tag->x0) . 'pt; top: ' . self::pt($tag->y0) . 'pt; width: ' . self::pt($tag->x1 - $tag->x0) . 'pt; height: ' . self::pt($tag->y1 - $tag->y0) . 'pt;">' . self::text($partName($letter)) . '</span>'), '');
            $sheets = self::sheetOf($landscape, $sheetH * self::PT, $headOf($this->word('overview_head', $locale, ['document' => $title])) . '<div class="' . ($marked ? 'room marked' : 'room') . '" style="' . $room . '">' . $drawn . '</div>' . $bar . $legendOf(null, $hasSpaces, $paperW, $footOf(1), 1, $m));
            foreach ($pages as $at => $page) {
                $deadline?->check();
                $sheets .= self::sheetOf($page->landscape(), $page->h, $headOf($this->word('part_head', $locale, ['document' => $title, 'part' => $partName($page->cell->letter)])) . $this->partPage($page, $cols, $rows, $plan->getWidthCm(), $plan->getLengthCm(), $drawOf, $marked ? $marksAt : null, $partName, $locale) . $legendOf($page->key, Iter\any([...$page->own, ...$page->grey], static fn (PlanItem $item): bool => isset($spacedIds[$item->id])), $page->w, $footOf($at + 2), $at + 2, $m));
            }

            return Str\format(
                '<!doctype html><html lang="%s"><head><meta charset="utf-8"><title>%s</title><style>%s</style></head><body>%s</body></html>',
                self::e($locale),
                self::e($title . ' · ' . $event->getName()),
                Str\format(self::STYLE, $paper->pageSize() . ($landscape ? ' landscape' : ''), (string) self::KEY_MM) . self::MARKS_STYLE . self::KEY_STYLE . Str\format(self::PARTS_STYLE, $paper->pageSize()),
                $sheets,
            );
        }

        return Str\format(
            '<!doctype html><html lang="%s"><head><meta charset="utf-8"><title>%s</title><style>%s</style></head><body>%s<div class="%s" style="%s">%s</div>%s%s</body></html>',
            self::e($locale),
            self::e($title . ' · ' . $event->getName()),
            Str\format(self::STYLE, $paper->pageSize() . ($landscape ? ' landscape' : ''), (string) self::KEY_MM) . ($marked || null !== $keyed ? self::MARKS_STYLE : '') . (null === $keyed ? '' : self::KEY_STYLE),
            $headOf($title),
            $marked ? 'room marked' : 'room',
            $room,
            $drawn,
            $bar,
            $legendOf($keyed[2] ?? null, $hasSpaces, $paperW, $file, 1, 1),
        );
    }

    /** Where the room starts under a head whose heading and event line wrap beside the as-of, in points from the paper's top. */
    private static function headTop(string $heading, string $line, string $made, float $acrossMm): float
    {
        $beside = $acrossMm - self::set($made) - 12 * self::PT_MM;
        $titleSet = static fn (string $text): float => InstrumentSans::width($text, self::TITLE_PT) * PlanKey::BOLD * self::PT_MM;

        return self::ROOM_TOP_PT + self::HEAD_LINE_PT * (LineBreaks::count($line, $beside, self::set(...)) - 1) + self::TITLE_LINE_PT * (LineBreaks::count($heading, $beside, $titleSet) - 1);
    }

    /** sc-124567: one page of a plan in parts, its own paper size on its side or upright, everything in it placed from the page's top-left inside the margins. */
    private static function sheetOf(bool $landscape, float $h, string $inner): string
    {
        return '<section class="sheet" style="page: ' . ($landscape ? 'wide' : 'tall') . '; height: ' . self::pt($h - self::HEAD_PT - 20) . 'pt;">' . $inner . '</section>';
    }

    /** sc-124567: the overview's part edges, 1.2 pt dashed, from the room's inside top-left in points; drawn, so never read. */
    private static function partEdges(int $cols, int $rows, float $roomW, float $roomH): string
    {
        $lines = '';
        for ($c = 1; $c < $cols; ++$c) {
            $x = $roomW * $c / $cols;
            $lines .= '<line x1="' . self::pt($x) . '" y1="0" x2="' . self::pt($x) . '" y2="' . self::pt($roomH) . '" stroke="#000" stroke-width="1.2" stroke-dasharray="4 3"/>';
        }
        for ($r = 1; $r < $rows; ++$r) {
            $y = $roomH * $r / $rows;
            $lines .= '<line x1="0" y1="' . self::pt($y) . '" x2="' . self::pt($roomW) . '" y2="' . self::pt($y) . '" stroke="#000" stroke-width="1.2" stroke-dasharray="4 3"/>';
        }

        return self::sheetLayer(0.0, 0.0, $roomW, $roomH, $lines);
    }

    /**
     * sc-124567: a part's page under its head: the room clipped to the part and the strips past its match lines, its neighbours' items grey, its own items with their references, the match lines, the key plan and the scale bar.
     *
     * @param array<string, callable(float, bool): string> $drawOf
     * @param ?Closure(float): list<FeatureMark>           $marksAt
     * @param Closure(string): string                      $partName
     */
    private function partPage(PartPage $page, int $cols, int $rows, int $roomW, int $roomL, array $drawOf, ?Closure $marksAt, Closure $partName, string $locale): string
    {
        $fit = $page->fit;
        $mm = $fit->s / self::PT;
        $edge = $page->frame->grown(2.0);
        $size = self::size($roomW * $mm, $roomL * $mm);
        $grey = self::unread(Str\join(Vec\map($page->grey, static fn (PlanItem $item): string => $drawOf[$item->id]($mm, false)), ''));
        $all = null === $marksAt ? [] : $marksAt($fit->s);
        $greyed = Dict\from_keys($page->greyFeatures, static fn (int $at): bool => true);
        $inked = Vec\values(Dict\filter_keys($all, static fn (int $at): bool => !isset($greyed[$at])));
        $faded = Vec\values(Dict\filter_keys($all, static fn (int $at): bool => isset($greyed[$at])));
        $marks = [] === $inked ? '' : self::featureMarks($inked, $roomW * $fit->s, $roomL * $fit->s);
        $fadedMarks = [] === $faded ? '' : self::featureMarks($faded, $roomW * $fit->s, $roomL * $fit->s);
        $walled = '<div class="room" style="left: ' . self::mm(($fit->ox - $edge->x0) / self::PT - self::WALL_PT * self::PT_MM) . 'mm; top: ' . self::mm(($fit->oy - $edge->y0) / self::PT - self::WALL_PT * self::PT_MM) . 'mm; ' . $size . '">' . $marks . '<div class="grey">' . $fadedMarks . $grey . '</div></div>';
        $clip = '<div class="clip" style="left: ' . self::pt($edge->x0 - self::SIDE_PT) . 'pt; top: ' . self::pt($edge->y0 - self::HEAD_PT) . 'pt; width: ' . self::pt($edge->x1 - $edge->x0) . 'pt; height: ' . self::pt($edge->y1 - $edge->y0) . 'pt;">' . $walled . '</div>';
        $reach = $page->reach;
        $own = '<div class="clip" style="left: ' . self::pt($reach->x0 - self::SIDE_PT) . 'pt; top: ' . self::pt($reach->y0 - self::HEAD_PT) . 'pt; width: ' . self::pt($reach->x1 - $reach->x0) . 'pt; height: ' . self::pt($reach->y1 - $reach->y0) . 'pt;">'
            . '<div class="room bare" style="left: ' . self::mm(($fit->ox - $reach->x0) / self::PT) . 'mm; top: ' . self::mm(($fit->oy - $reach->y0) / self::PT) . 'mm; ' . $size . '">'
            . Str\join(Vec\map($page->own, static fn (PlanItem $item): string => $drawOf[$item->id]($mm, false)), '') . '</div></div>';
        $bare = '<div class="room bare" style="left: ' . self::mm(($fit->ox - self::SIDE_PT) / self::PT) . 'mm; top: ' . self::mm(($fit->oy - self::HEAD_PT) / self::PT) . 'mm; ' . $size . '">' . self::refLines($page->refs, $fit) . self::refs($page->refs, $fit) . '</div>';

        $shapes = '';
        foreach ($page->matches as $match) {
            $turn = $match->upright ? ' transform="rotate(-90 ' . self::pt($match->label->x) . ' ' . self::pt($match->label->y) . ')"' : '';
            $text = '<text x="' . self::pt($match->label->x) . '" y="' . self::pt($match->label->y + PartedSheet::MATCH_PT * 0.35) . '" font-family="Instrument Sans" font-size="' . self::pt(PartedSheet::MATCH_PT) . '" font-weight="700" text-anchor="middle"' . $turn;
            $shapes .= '<line x1="' . self::pt($match->from->x) . '" y1="' . self::pt($match->from->y) . '" x2="' . self::pt($match->to->x) . '" y2="' . self::pt($match->to->y) . '" stroke="#000" stroke-width="1.2" stroke-dasharray="4 3"/>'
                . $text . ' fill="#fff" stroke="#fff" stroke-width="2.5" stroke-linejoin="round">' . self::e($partName($match->letter)) . '</text>'
                . $text . ' fill="#000">' . self::e($partName($match->letter)) . '</text>';
        }
        $plan = $page->keyPlan;
        $k = ($plan->x1 - $plan->x0) / Math\maxva(1, $roomW);
        foreach (PartedSheet::cells($roomW, $roomL, $cols, $rows) as $cell) {
            $mine = $cell->letter === $page->cell->letter;
            $x = $plan->x0 + $cell->box->x0 * $k;
            $y = $plan->y0 + $cell->box->y0 * $k;
            $w = ($cell->box->x1 - $cell->box->x0) * $k;
            $h = ($cell->box->y1 - $cell->box->y0) * $k;
            $shapes .= '<rect x="' . self::pt($x) . '" y="' . self::pt($y) . '" width="' . self::pt($w) . '" height="' . self::pt($h) . '" fill="' . ($mine ? '#000' : '#fff') . '" stroke="#000" stroke-width="0.5"/>'
                . '<text x="' . self::pt($x + $w / 2) . '" y="' . self::pt($y + $h / 2 + PartedSheet::MATCH_PT * 0.35) . '" font-family="Instrument Sans" font-size="' . self::pt(PartedSheet::MATCH_PT) . '" font-weight="700" text-anchor="middle" fill="' . ($mine ? '#fff' : '#000') . '">' . self::e($cell->letter) . '</text>';
        }
        $shapes .= '<rect x="' . self::pt($plan->x0) . '" y="' . self::pt($plan->y0) . '" width="' . self::pt($plan->x1 - $plan->x0) . '" height="' . self::pt($plan->y1 - $plan->y0) . '" fill="none" stroke="#000" stroke-width="1"/>'
            . self::drawnChips($page->chips);
        $bar = '<p class="scale" style="left: ' . self::mm(($page->frame->x0 - self::SIDE_PT) / self::PT) . 'mm; top: ' . self::mm(($page->frame->y1 - self::HEAD_PT) / self::PT + 14 * self::PT_MM) . 'mm;"><i style="width: ' . self::mm(self::SCALE_CM * $mm) . 'mm"></i>' . self::text($this->word('scale', $locale)) . '</p>';

        return $clip . $own . $bare . self::pageLayer($page->w, $page->h - 20, $shapes) . $bar;
    }

    /**
     * @param Closure(float, Sheet): list<Chip> $placeAt
     *
     * @return array{0: float, 1: list<Chip>, 2: bool} sc-5032's scale, else smaller by just enough for every margin name to fit with a clear line; false when none did
     */
    private static function laidOut(Closure $placeAt, int $roomW, int $roomL, float $scale, float $sheetW, float $across): array
    {
        $chips = [];
        $drawnAt = $scale;
        $settled = false;

        for ($tries = 0; $tries < 24; ++$tries) {
            $drawnAt = $scale;
            $pt = $scale * self::PT;
            $sheet = new Sheet($roomW * $pt, $roomL * $pt, self::SIDE_PT + ($across - $roomW * $scale) / 2 * self::PT, $sheetW * self::PT, self::BELOW_PT);
            $chips = $placeAt($pt, $sheet);
            $over = FeatureChips::overrun($chips, $sheet);
            $stuck = Iter\any($chips, static fn (Chip $one): bool => $one->full);

            if ($over <= 0 && !$stuck) {
                $settled = true;

                break;
            }

            $scale = Math\maxva(0.001, Math\minva($stuck ? $pt * 0.94 : \INF, ($roomW * $pt - 2 * ($over + 1)) / $roomW)) / self::PT;
        }

        return [$drawnAt, $chips, $settled];
    }

    /** @return Closure(float): float the most any of them takes on a page this wide */
    private static function most(Closure ...$each): Closure
    {
        return static function (float $w) use ($each): float {
            $most = 0.0;
            foreach ($each as $one) {
                $most = Math\maxva($most, Type\float()->assert($one($w)));
            }

            return $most;
        };
    }

    /**
     * @param non-empty-list<Closure(float, Sheet): list<Chip>> $placesAt the reader's first
     *
     * @return ?array{float, list<Chip>} sc-144352: the overview's scale at which every language's feature names settle, and the reader's chips; null when one never does
     */
    private static function laidOutInEvery(array $placesAt, int $roomW, int $roomL, float $scale, float $sheetW, float $across): ?array
    {
        for ($rounds = 0; $rounds < 6; ++$rounds) {
            $laid = [];
            foreach ($placesAt as $placeAt) {
                $laid[] = self::laidOut($placeAt, $roomW, $roomL, $scale, $sheetW, $across);
            }
            if (Iter\any($laid, static fn (array $one): bool => !$one[2])) {
                return null;
            }
            $least = Math\minva(\INF, ...Vec\map($laid, static fn (array $one): float => $one[0]));
            if (Iter\all($laid, static fn (array $one): bool => $one[0] === $least)) {
                return [$least, $laid[0][1]];
            }
            $scale = $least;
        }

        return null;
    }

    /** @return list<string> the chip's lines: the host's name as typed, or the kind's word, wrapped from 132 pt; an Exit's starts with "Exit" */
    private function named(SeatingFeature $feature, string $locale): array
    {
        $name = $feature->getName();
        $kind = $this->word('feature.' . $feature->getKind()->value, $locale);
        $typed = null === $name || '' === $name ? null : $name;

        if (RoomFeatureKind::Exit === $feature->getKind()) {
            return null === $typed || $typed === $kind ? [$kind] : [$kind, ...FeatureChips::wrap($typed)];
        }

        return FeatureChips::wrap($typed ?? $kind);
    }

    private static function besideOf(float $xCm, float $yCm, string $text, ?string $section): Label
    {
        return self::labelOf($xCm + self::CHAIR_CM / 2 + self::BESIDE_GAP_CM, $yCm - self::BESIDE_HALF_CM, $text, $section, true);
    }

    /** @param float $gapPt how far below $yCm the name starts, in points, whatever the scale */
    private static function labelOf(float $xCm, float $yCm, string $text, ?string $section, bool $beside, float $gapPt = 0.0): Label
    {
        $wide = Math\maxva(InstrumentSans::width($text, self::LABEL_PT), null === $section ? 0.0 : InstrumentSans::width($section, self::LABEL_PT)) + 2 * Label::EDGE;

        return new Label($xCm, $yCm, $wide, self::LABEL_PT * 1.15 + (null === $section ? 0.0 : self::LABEL_PT * 1.15), $beside, $gapPt);
    }

    /** @return list<Box> each of the table's wheelchair spaces in centimetres: the chair-sized square drawn on its seat, as far as it reaches once the table turns */
    private static function spacesOf(SeatingTable $table): array
    {
        $angle = $table->getRotation() * Math\PI / 180;
        $side = self::CHAIR_CM * (Math\abs(Math\cos($angle)) + Math\abs(Math\sin($angle)));
        $chairs = FloorGeometry::chairs($table->getShape(), $table->getSeats(), $table->getEndSeats(), $table->getWidthCm(), $table->getLengthCm());

        return Vec\filter_nulls(Vec\map_with_key($chairs, static function (int $index, array $at) use ($table, $side): ?Box {
            if (!Iter\contains($table->getWheelchairSpaces(), $index + 1)) {
                return null;
            }
            $seat = FeatureMark::turn($at[0], $at[1], $table->getRotation());

            return Box::around($table->getXCm() + $seat->x, $table->getYCm() + $seat->y, $side, $side);
        }));
    }

    /** @param array{x0: float, y0: float, x1: float, y1: float} $box */
    private static function solidOf(array $box): Solid
    {
        return Solid::boxed(Box::of($box));
    }

    /**
     * @param list<int>                  $unusable
     * @param array<int, 'taken'|'held'> $taken
     * @param list<int>                  $spaces
     *
     * @return callable(float, bool): string
     */
    private function table(string $name, ?string $section, TableShape $shape, int $seats, int $endSeats, int $widthCm, int $lengthCm, int $rotation, int $x, int $y, array $unusable, array $taken, string $locale, string $dash, array $spaces): callable
    {
        return function (float $scale, bool $named) use ($name, $section, $shape, $seats, $endSeats, $widthCm, $lengthCm, $rotation, $x, $y, $unusable, $taken, $locale, $dash, $spaces): string {
            $drawn = [];
            $apart = '';
            foreach (FloorGeometry::chairs($shape, $seats, $endSeats, $widthCm, $lengthCm) as $index => [$cx, $cy]) {
                $state = $this->state($index + 1, $unusable, $taken);
                if (Iter\contains($spaces, $index + 1)) {
                    $apart .= $this->space($cx, $cy, isset($taken[$index + 1]), $scale, $widthCm / 2, $lengthCm / 2, $locale);
                } elseif ('unusable' === $state) {
                    $apart .= $this->chair($cx, $cy, $state, $scale, $widthCm / 2, $lengthCm / 2, $locale);
                } else {
                    $drawn[] = [($widthCm / 2 + $cx - self::CHAIR_CM / 2) * $scale, ($lengthCm / 2 + $cy - self::CHAIR_CM / 2) * $scale, $state];
                }
            }
            $box = self::box($x - $widthCm / 2, $y - $lengthCm / 2, $widthCm, $lengthCm, $scale);
            [$halfW, $halfL] = FloorGeometry::extent($shape, $widthCm, $lengthCm, $endSeats);
            $below = $shape->isRound() ? $halfL : $this->reach(2 * $halfW, 2 * $halfL, $rotation);

            return '<div class="item table ' . ($shape->isRound() ? 'round' : 'long') . '" style="' . $box . ($rotation > 0 ? ' transform: rotate(' . $rotation . 'deg);' : '') . '">' . $this->outline($shape, $widthCm * $scale, $lengthCm * $scale, $dash, $name, $drawn, self::CHAIR_CM * $scale) . $apart . '</div>'
                . ($named ? $this->label($x, $y + $below + self::LABEL_GAP_MM / $scale, $scale, $name . ' ' . $this->countOf($seats, $unusable, $taken, $locale), $section) : '');
        };
    }

    /**
     * @param list<int>                  $unusable
     * @param array<int, 'taken'|'held'> $taken
     */
    private function countOf(int $seats, array $unusable, array $taken, string $locale): string
    {
        $count = Iter\count(Vec\filter(Vec\range(1, $seats), static fn (int $n): bool => isset($taken[$n]) && !Iter\contains($unusable, $n)));
        $usable = $seats - Iter\count(Vec\filter($unusable, static fn (int $n): bool => $n >= 1 && $n <= $seats));

        return $this->word('taken_of', $locale, ['taken' => $count, 'seats' => $usable]);
    }

    /**
     * @param list<int>                  $unusable
     * @param array<int, 'taken'|'held'> $taken
     *
     * @return callable(float, bool): string
     */
    private function row(string $label, ?string $section, int $seats, int $spacingCm, int $rotation, int $x, int $y, array $unusable, array $taken, string $locale): callable
    {
        return function (float $scale, bool $named) use ($label, $section, $seats, $spacingCm, $rotation, $x, $y, $unusable, $taken, $locale): string {
            $length = $spacingCm * $seats;
            $chairs = '';
            for ($n = 1; $n <= $seats; ++$n) {
                $chairs .= $this->chair(($n - 0.5) * $spacingCm - $length / 2, 0.0, $this->state($n, $unusable, $taken), $scale, $length / 2, self::CHAIR_CM / 2, $locale);
            }
            $box = self::box($x - $length / 2, $y - self::CHAIR_CM / 2, $length, self::CHAIR_CM, $scale);

            return '<div class="item" style="' . $box . ($rotation > 0 ? ' transform: rotate(' . $rotation . 'deg);' : '') . '">' . $chairs . '</div>'
                . ($named ? $this->label($x, $y + $this->reach($length, self::CHAIR_CM, $rotation) + self::ROW_GAP_CM, $scale, $this->word('row_name', $locale, ['label' => $label]) . ' ' . $this->countOf($seats, $unusable, $taken, $locale), $section) : '');
        };
    }

    /** @param array<int, 'taken'|'held'> $claimed */
    private function rowItem(SeatingRow $row, array $claimed, string $locale): PlanItem
    {
        $spacing = $row->getSpacingCm();
        $along = $row->getSeats();
        $from = -$spacing * $along / 2;
        $chairs = Vec\map(Vec\range(1, $along), static fn (int $n): Point => new Point($from + ($n - 0.5) * $spacing, 0.0));
        $name = $this->word('row_name', $locale, ['label' => $row->getLabel()]);

        return new PlanItem($row->getId()->toRfc4122(), null, $row->getLabel(), $name, $row->getSection()?->getId()->toRfc4122(), $row->getXCm(), $row->getYCm(), $row->getRotation(), 0, 0, $chairs, $this->countOf($row->getSeats(), $row->getUnusableSeats(), $claimed, $locale), true);
    }

    /** @return callable(float, bool): string */
    private function single(string $name, ?string $section, int $x, int $y, bool $unusable, ?string $taken, string $locale): callable
    {
        return fn (float $scale, bool $named): string => '<div class="item" style="' . self::box($x - self::CHAIR_CM / 2, $y - self::CHAIR_CM / 2, self::CHAIR_CM, self::CHAIR_CM, $scale) . '">' . $this->chair(0.0, 0.0, match (true) {
            $unusable => 'unusable',
            null !== $taken => $taken,
            default => 'empty',
        }, $scale, self::CHAIR_CM / 2, self::CHAIR_CM / 2, $locale) . '</div>'
            . ($named ? $this->label($x + self::CHAIR_CM / 2 + self::BESIDE_GAP_CM, $y, $scale, $name, $section, true) : '');
    }

    /**
     * @param list<int>                  $unusable
     * @param array<int, 'taken'|'held'> $taken
     */
    private function state(int $number, array $unusable, array $taken): string
    {
        return match (true) {
            Iter\contains($unusable, $number) => 'unusable',
            isset($taken[$number]) => $taken[$number],
            default => 'empty',
        };
    }

    private function chair(float $cx, float $cy, string $state, float $scale, float $halfW, float $halfH, string $locale): string
    {
        $box = self::box($halfW + $cx - self::CHAIR_CM / 2, $halfH + $cy - self::CHAIR_CM / 2, self::CHAIR_CM, self::CHAIR_CM, $scale);

        return '<span class="chair ' . $state . '" style="' . $box . '">' . ('unusable' === $state ? $this->cross($locale) : '') . '</span>';
    }

    private function cross(string $locale): string
    {
        return Str\format(self::CROSS, self::e($this->word('unusable', $locale)));
    }

    private function space(float $cx, float $cy, bool $taken, float $scale, float $halfW, float $halfH, string $locale): string
    {
        $box = self::box($halfW + $cx - self::CHAIR_CM / 2, $halfH + $cy - self::CHAIR_CM / 2, self::CHAIR_CM, self::CHAIR_CM, $scale);

        $edge = $taken ? '' : ' ' . self::drawn(SpaceEdge::svg(self::CHAIR_CM * $scale * self::PT));

        return '<span class="space' . ($taken ? ' taken' : '') . '" style="' . $box . $edge . '"><img alt="' . self::e($this->word('wheelchair_space', $locale)) . '" src="data:image/svg+xml,' . \rawurlencode(Str\format(self::WHEELCHAIR, $taken ? '#fff' : '#000')) . '"></span>';
    }

    /** @param list<FeatureMark> $marks hatched in 0.6 pt lines 4 pt apart at 45° to the sheet whatever their turn */
    private static function featureMarks(array $marks, float $roomW, float $roomH): string
    {
        $shapes = '';
        foreach ($marks as $mark) {
            $outline = $mark->outline();
            $points = Str\join(Vec\map($outline, static fn (Point $p): string => self::pt($p->x) . ',' . self::pt($p->y)), ' ');

            if (RoomFeatureKind::Exit === $mark->kind) {
                $shapes .= '<polygon points="' . $points . '" fill="#000" stroke="#000" stroke-width="1.2"/>';

                continue;
            }

            $low = \INF;
            $high = -\INF;
            foreach ($outline as $p) {
                $low = Math\minva($low, $p->x + $p->y);
                $high = Math\maxva($high, $p->x + $p->y);
            }
            $hatch = '';
            $step = 4 * Math\sqrt(2.0);
            for ($c = Math\ceil($low / $step) * $step; $c <= $high; $c += $step) {
                $span = self::clipped($outline, new Point($c / 2, $c / 2), new Point(1.0, -1.0));
                if (null !== $span) {
                    $hatch .= 'M' . self::pt($span->from->x) . ' ' . self::pt($span->from->y) . 'L' . self::pt($span->to->x) . ' ' . self::pt($span->to->y);
                }
            }
            $edge = FeatureShape::Oval === $mark->shape
                ? '<ellipse cx="' . self::pt($mark->x) . '" cy="' . self::pt($mark->y) . '" rx="' . self::pt($mark->w / 2) . '" ry="' . self::pt($mark->l / 2) . '" transform="rotate(' . $mark->rotation . ' ' . self::pt($mark->x) . ' ' . self::pt($mark->y) . ')"'
                : '<polygon points="' . $points . '"';
            $shapes .= ('' === $hatch ? '' : '<path d="' . $hatch . '" stroke="#000" stroke-width="0.6" fill="none"/>')
                . $edge . ' fill="none" stroke="#000" stroke-width="1.2"' . (RoomFeatureKind::Area === $mark->kind ? ' stroke-dasharray="5 3"' : '') . '/>';
        }

        return self::sheetLayer(-self::BLEED_PT, -self::BLEED_PT, $roomW + 2 * self::BLEED_PT, $roomH + 2 * self::BLEED_PT, $shapes);
    }

    /** @param list<Chip> $chips */
    private static function leaders(array $chips, float $roomH, float $left, float $paperW): string
    {
        $lines = '';
        $above = self::BLEED_PT;
        $below = self::BLEED_PT;
        foreach ($chips as $chip) {
            foreach ($chip->leader ?? [] as $point) {
                $above = Math\maxva($above, 2 - $point->y);
                $below = Math\maxva($below, $point->y - $roomH + 2);
            }
            $dot = null === $chip->leader ? null : Iter\last($chip->leader);
            if (null === $chip->leader || null === $dot) {
                continue;
            }
            foreach ($chip->runs() as $run) {
                $lines .= '<polyline points="' . Str\join(Vec\map($run, static fn (Point $p): string => self::pt($p->x) . ',' . self::pt($p->y)), ' ') . '" fill="none" stroke="#000" stroke-width="0.75"/>';
            }
            $lines .= '<circle cx="' . self::pt($dot->x) . '" cy="' . self::pt($dot->y) . '" r="1.6" fill="#000"/>';
        }

        return '' === $lines ? '' : self::sheetLayer(-$left, -$above, $paperW, $roomH + $above + $below, $lines);
    }

    /** @param list<Ref> $refs each line from its reference to the dot on its item, drawn, so never read */
    private static function refLines(array $refs, Frame $fit): string
    {
        $lines = '';
        foreach ($refs as $ref) {
            $dot = null === $ref->leader ? null : Iter\last($ref->leader);
            if (null === $ref->leader || null === $dot) {
                continue;
            }
            $lines .= '<polyline points="' . Str\join(Vec\map($ref->leader, static fn (Point $p): string => self::pt($p->x - $fit->ox) . ',' . self::pt($p->y - $fit->oy)), ' ') . '" fill="none" stroke="#000" stroke-width="' . self::pt(ReferenceLines::LINE_PT) . '"/>'
                . '<circle cx="' . self::pt($dot->x - $fit->ox) . '" cy="' . self::pt($dot->y - $fit->oy) . '" r="' . ReferenceLines::DOT_R . '" fill="#000" stroke="#fff" stroke-width="0.5"/>';
        }

        return '' === $lines ? '' : self::sheetLayer(-$fit->ox, -$fit->oy, $fit->w, $fit->h, $lines);
    }

    /** @param list<Ref> $refs on its own top, or off its item with a white edge; its cap height centres on the box, as Instrument Sans's ascent and descent are */
    private static function refs(array $refs, Frame $fit): string
    {
        $html = '';
        foreach ($refs as $ref) {
            $box = $ref->inside ? $ref->box : $ref->box->grown(1.0);
            $html .= '<span class="ref' . ($ref->inside ? '' : ' off') . '" style="left: ' . self::mm(($box->x0 - $fit->ox) / self::PT) . 'mm; top: ' . self::mm(($box->y0 - $fit->oy) / self::PT) . 'mm; width: ' . self::mm(($box->x1 - $box->x0) / self::PT) . 'mm; height: ' . self::mm(($box->y1 - $box->y0) / self::PT) . 'mm; line-height: ' . self::pt($box->y1 - $box->y0) . 'pt; font-size: ' . self::pt($ref->px) . 'pt;">' . self::text($ref->text) . '</span>';
        }

        return $html;
    }

    /** sc-111738's key as one table, tagged as such: each row set in its column by a move, every row's own height nothing, so none falls past the page before it moves; the separators and the rule are drawn. */
    private function keyTable(Key $key, float $paperW, string $locale): string
    {
        $columns = [$this->word('key_on_plan', $locale), $this->word('key_name', $locale), $this->word('key_seated', $locale)];
        $headY = PlanKey::HEAD_PT * 1.3;
        $columnsY = $headY + ItemReferences::LEAST_PT * 1.3 / 2;
        $dot = InstrumentSans::width(' · ', ItemReferences::LEAST_PT);
        $starts = [0.0, $key->refW, $key->refW + PlanKey::CELL_GAP + $key->nameW];
        $at = 0.0;
        $heads = '';
        $marks = '';
        foreach ($columns as $index => $column) {
            if ($index > 0) {
                $marks .= '<circle cx="' . self::pt($key->x0 + $at - $dot / 2) . '" cy="' . self::pt($key->y0 + $columnsY) . '" r="0.55" fill="#333"/>';
            }
            $heads .= '<th scope="col" style="transform: translate(' . self::pt($at - $starts[$index]) . 'pt, ' . self::pt($columnsY) . 'pt);">' . self::text($column) . '</th>';
            $at += InstrumentSans::width($column, ItemReferences::LEAST_PT) + $dot;
        }
        $ruleY = $key->y0 + $columnsY + ItemReferences::LEAST_PT * 0.8;
        $marks .= '<line x1="' . self::pt($key->x0) . '" y1="' . self::pt($ruleY) . '" x2="' . self::pt($paperW - PlanKey::RIGHT) . '" y2="' . self::pt($ruleY) . '" stroke="#000" stroke-width="0.75"/>';

        $body = Str\join(Vec\map($key->rows, static function (KeyRow $row) use ($key): string {
            $move = 'transform: translate(' . self::pt($row->x - $key->x0) . 'pt, ' . self::pt($row->y - $key->y0) . 'pt);';
            if ($row->isSection()) {
                return '<tr style="' . $move . '"><th scope="row" colspan="3">' . self::text($row->lines[0] ?? '') . '</th></tr>';
            }
            $lines = 1 === Iter\count($row->lines) ? self::text($row->lines[0]) : Str\join(Vec\map_with_key($row->lines, static fn (int $i, string $line): string => '<span' . (0 === $i ? '' : ' style="transform: translateY(' . self::pt($i * $key->lead) . 'pt);"') . '>' . self::text($line) . '</span>'), '');

            return '<tr style="' . $move . '"><td class="r">' . self::text($row->ref ?? '') . '</td><td class="n">' . $lines . '</td><td class="c">' . self::text($row->count) . '</td></tr>';
        }), '');

        return self::pageLayer($paperW, $ruleY + 2, $marks)
            . '<div class="key-at" style="left: ' . self::pt($key->x0 - self::SIDE_PT) . 'pt; top: ' . self::pt($key->y0 - self::HEAD_PT) . 'pt; width: ' . self::pt($key->colW) . 'pt;"><table class="item-key" style="font-size: ' . self::pt($key->px) . 'pt;">'
            . '<caption style="transform: translateY(' . self::pt($headY / 2) . 'pt);">' . self::text($this->word('key_heading', $locale)) . '</caption>'
            . '<colgroup><col style="width: ' . self::pt($key->refW) . 'pt;"><col style="width: ' . self::pt(PlanKey::CELL_GAP + $key->nameW) . 'pt;"><col style="width: ' . self::pt(PlanKey::CELL_GAP + $key->countW) . 'pt;"></colgroup>'
            . '<thead><tr>' . $heads . '</tr></thead><tbody>' . $body . '</tbody></table></div>';
    }

    /** Over the page from the paper's top-left, in points, as a background: drawn, so never read. */
    private static function pageLayer(float $w, float $h, string $shapes): string
    {
        $svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' . self::pt($w) . ' ' . self::pt($h) . '">' . $shapes . '</svg>';

        return '<span class="marks" style="left: ' . self::pt(-self::SIDE_PT) . 'pt; top: ' . self::pt(-self::HEAD_PT) . 'pt; width: ' . self::pt($w) . 'pt; height: ' . self::pt($h) . 'pt; ' . self::drawn($svg) . '"></span>';
    }

    /** @param list<Chip> $chips */
    private function chips(array $chips, string $locale): string
    {
        $html = '';
        foreach ($chips as $chip) {
            $exit = RoomFeatureKind::Exit === $chip->kind;
            $box = $chip->box();
            $sign = $exit ? '<img alt="' . self::e($this->word('feature.exit', $locale)) . '" src="data:image/svg+xml,' . \rawurlencode(self::EXIT_SIGN) . '">' : '';
            $html .= '<div class="chip' . ($exit ? ' exit' : '') . '" style="left: ' . self::mm($box->x0 / self::PT) . 'mm; top: ' . self::mm($box->y0 / self::PT) . 'mm; width: ' . self::mm($chip->w / self::PT) . 'mm; height: ' . self::mm($chip->h / self::PT) . 'mm;">'
                . $sign . Str\join(Vec\map($chip->lines, self::text(...)), '<br>') . '</div>';
        }

        return $html;
    }

    /**
     * sc-145401: a part page's feature names as the overview's chips look, each with its line and dot, drawn, so never read: the overview carries each name in the PDF's text once.
     *
     * @param list<Chip> $chips on the paper
     */
    private static function drawnChips(array $chips): string
    {
        $shapes = '';
        foreach ($chips as $chip) {
            $dot = null === $chip->leader ? null : Iter\last($chip->leader);
            if (null !== $chip->leader && null !== $dot) {
                $shapes .= '<polyline points="' . Str\join(Vec\map($chip->leader, static fn (Point $p): string => self::pt($p->x) . ',' . self::pt($p->y)), ' ') . '" fill="none" stroke="#000" stroke-width="0.75"/>'
                    . '<circle cx="' . self::pt($dot->x) . '" cy="' . self::pt($dot->y) . '" r="1.6" fill="#000"/>';
            }
        }
        foreach ($chips as $chip) {
            $box = $chip->box();
            $exit = RoomFeatureKind::Exit === $chip->kind;
            $inset = 0.75;
            $shapes .= '<rect x="' . self::pt($box->x0 + $inset / 2) . '" y="' . self::pt($box->y0 + $inset / 2) . '" width="' . self::pt($chip->w - $inset) . '" height="' . self::pt($chip->h - $inset) . '" rx="3" fill="#fff" stroke="#000" stroke-width="0.75"/>';
            foreach ($chip->lines as $n => $line) {
                $baseline = $box->y0 + $inset + 1.5 + $n * FeatureChips::LINE + FeatureChips::LINE / 2 + 12 * 0.35;
                $x = $exit ? $box->x0 + $inset + FeatureChips::PAD + (0 === $n ? FeatureChips::EXIT_MARK + 4 : 0.0) : ($box->x0 + $box->x1) / 2;
                if ($exit && 0 === $n) {
                    $shapes .= '<svg x="' . self::pt($box->x0 + $inset + FeatureChips::PAD) . '" y="' . self::pt($baseline + 2 - FeatureChips::EXIT_MARK) . '" width="' . self::pt(FeatureChips::EXIT_MARK) . '" height="' . self::pt(FeatureChips::EXIT_MARK) . '"' . Str\slice(self::EXIT_SIGN, 4);
                }
                $shapes .= '<text x="' . self::pt($x) . '" y="' . self::pt($baseline) . '" font-family="Instrument Sans" font-size="12" font-weight="600"' . ($exit ? '' : ' text-anchor="middle"') . ' fill="#000">' . self::e($line) . '</text>';
            }
        }

        return $shapes;
    }

    /** @param list<Point> $outline convex; the part of the line through $from along $along inside it (Cyrus–Beck), or null when it misses */
    private static function clipped(array $outline, Point $from, Point $along): ?Segment
    {
        $count = Iter\count($outline);
        $mx = Math\sum_floats(Vec\map($outline, static fn (Point $p): float => $p->x)) / $count;
        $my = Math\sum_floats(Vec\map($outline, static fn (Point $p): float => $p->y)) / $count;
        $enter = -\INF;
        $leave = \INF;

        foreach ($outline as $i => $p) {
            $q = $outline[($i + 1) % $count];
            $nx = $p->y - $q->y;
            $ny = $q->x - $p->x;
            if ($nx * ($mx - $p->x) + $ny * ($my - $p->y) < 0) {
                [$nx, $ny] = [-$nx, -$ny];
            }
            $den = $nx * $along->x + $ny * $along->y;
            $num = $nx * ($from->x - $p->x) + $ny * ($from->y - $p->y);
            if (0.0 === $den) {
                if ($num < 0) {
                    return null;
                }

                continue;
            }
            if ($den > 0) {
                $enter = Math\maxva($enter, -$num / $den);
            } else {
                $leave = Math\minva($leave, -$num / $den);
            }
        }

        return $leave - $enter <= 1e-6 ? null : new Segment(new Point($from->x + $enter * $along->x, $from->y + $enter * $along->y), new Point($from->x + $leave * $along->x, $from->y + $leave * $along->y));
    }

    /** Laid over the room from its inside top-left, in points, as a background: drawn, so never read. */
    private static function sheetLayer(float $x, float $y, float $w, float $h, string $shapes): string
    {
        $svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' . self::pt($x) . ' ' . self::pt($y) . ' ' . self::pt($w) . ' ' . self::pt($h) . '">' . $shapes . '</svg>';

        return '<span class="marks" style="left: ' . self::mm($x / self::PT) . 'mm; top: ' . self::mm($y / self::PT) . 'mm; width: ' . self::mm($w / self::PT) . 'mm; height: ' . self::mm($h / self::PT) . 'mm; ' . self::drawn($svg) . '"></span>';
    }

    private static function pt(float $value): string
    {
        return Str\format_number($value, 2, '.', '');
    }

    /** @param array<string, array{name: string, dash: string}> $sections */
    private function dashOf(?SeatingSection $section, array $sections): string
    {
        return null === $section ? '' : ($sections[$section->getId()->toRfc4122()]['dash'] ?? '');
    }

    /**
     * An unusable chair and a wheelchair space stay beside the image, each with its own words, so a reader still hears them.
     *
     * @param list<array{float, float, string}> $chairs each chair's left and top in millimetres from the table's, and whether it is empty, taken or held
     */
    private function outline(TableShape $shape, float $widthMm, float $heightMm, string $dash, string $name, array $chairs, float $chairMm): string
    {
        $mark = $shape->isRound()
            ? '<ellipse cx="' . self::mm($widthMm / 2) . '" cy="' . self::mm($heightMm / 2) . '" rx="' . self::mm($widthMm / 2) . '" ry="' . self::mm($heightMm / 2) . '"'
            : '<rect x="0" y="0" width="' . self::mm($widthMm) . '" height="' . self::mm($heightMm) . '"';
        $shapes = $mark . ' fill="#fff" stroke="#000" stroke-width="0.35"' . ('' === $dash ? '' : ' stroke-dasharray="' . $dash . '"') . '/>';
        [$x0, $y0, $x1, $y1] = [0.0, 0.0, $widthMm, $heightMm];
        $r = $chairMm / 2 - self::CHAIR_RIM_MM / 2;
        foreach ($chairs as [$left, $top, $state]) {
            [$cx, $cy] = [self::mm($left + $chairMm / 2), self::mm($top + $chairMm / 2)];
            $shapes .= '<circle class="chair ' . $state . '" cx="' . $cx . '" cy="' . $cy . '" r="' . self::mm($r) . '" fill="' . ('taken' === $state ? '#000' : '#fff') . '" stroke="#000" stroke-width="' . self::CHAIR_RIM_MM . '"/>'
                . ('held' === $state ? '<path d="M' . $cx . ' ' . self::mm($top + $chairMm / 2 - $r) . 'A' . self::mm($r) . ' ' . self::mm($r) . ' 0 0 0 ' . $cx . ' ' . self::mm($top + $chairMm / 2 + $r) . 'Z" fill="#000"/>' : '');
            [$x0, $y0, $x1, $y1] = [Math\minva($x0, $left), Math\minva($y0, $top), Math\maxva($x1, $left + $chairMm), Math\maxva($y1, $top + $chairMm)];
        }
        $view = self::mm($x0 - 0.35) . ' ' . self::mm($y0 - 0.35) . ' ' . self::mm($x1 - $x0 + 0.7) . ' ' . self::mm($y1 - $y0 + 0.7);
        $svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' . $view . '">' . $shapes . '</svg>';

        return '<img class="outline" alt="' . self::e($name) . '" style="left: ' . self::mm($x0 - 0.35) . 'mm; top: ' . self::mm($y0 - 0.35) . 'mm; width: ' . self::mm($x1 - $x0 + 0.7) . 'mm; height: ' . self::mm($y1 - $y0 + 0.7) . 'mm;" src="data:image/svg+xml,' . \rawurlencode($svg) . '">';
    }

    /** The name and its section on white, so a name that runs past the room cuts through its wall rather than printing black on it. */
    private function label(float $x, float $y, float $scale, string $name, ?string $section, bool $beside = false): string
    {
        $lines = '<b>' . self::text($name) . '</b>' . (null === $section ? '' : '<br><span>' . self::text($section) . '</span>');

        return $beside
            ? '<div class="label beside" style="' . self::box($x, $y - self::BESIDE_HALF_CM, 220, 2 * self::BESIDE_HALF_CM, $scale) . '">' . $lines . '</div>'
            : '<div class="label" style="' . self::anchor($x, $y, (null === $section ? 1 : 2) * self::LABEL_PT * 1.15 * self::PT_MM, $scale) . '">' . $lines . '</div>';
    }

    private function reach(float $widthCm, float $lengthCm, int $rotation): float
    {
        $angle = $rotation * Math\PI / 180;

        return Math\abs(Math\sin($angle)) * $widthCm / 2 + Math\abs(Math\cos($angle)) * $lengthCm / 2;
    }

    /** @param array<string, int|string> $parameters */
    private function word(string $key, string $locale, array $parameters = []): string
    {
        return $this->translator->trans('seating_print.' . $key, $parameters, 'messages', $locale);
    }

    /** A box wider than any paper, centred on the point, so the renderer centres the label without measuring it; its height is already in millimetres, as lines of type do not scale with the plan. */
    private static function anchor(float $x, float $y, float $heightMm, float $scale): string
    {
        return 'left: ' . self::mm($x * $scale - self::LABEL_SPAN_MM / 2) . 'mm; top: ' . self::mm($y * $scale) . 'mm; width: ' . self::mm(self::LABEL_SPAN_MM) . 'mm; height: ' . self::mm($heightMm) . 'mm;';
    }

    private static function box(float $left, float $top, float $width, float $height, float $scale): string
    {
        return 'left: ' . self::mm($left * $scale) . 'mm; top: ' . self::mm($top * $scale) . 'mm; width: ' . self::mm($width * $scale) . 'mm; height: ' . self::mm($height * $scale) . 'mm;';
    }

    /** What stays free under the room: the scale, the legend's first two lines and a one-line foot, and one more line of either for each line it takes beyond those. */
    private static function under(int $legendLines, int $footLines): float
    {
        return self::UNDER_ROOM_PT + self::LEGEND_LINE_PT * Math\maxva(0, $legendLines - self::LEGEND_LINES_HELD) + self::FOOT_LINE_PT * ($footLines - 1);
    }

    /**
     * @param list<string> $states
     * @param list<string> $sections
     *
     * @return int the legend's lines at 12 pt: the seat states, each after its 3.2 mm key, then the sections, each after its 8 mm dash, and the proposed note; an item wider than the legend wraps within itself, on lines of its own
     */
    private static function legendLines(array $states, array $sections, string $proposed, float $acrossMm): int
    {
        $item = static function (string $word, float $markMm) use ($acrossMm): array {
            $wide = self::set($word) + $markMm + 1.5 + 6;
            $within = (int) Math\ceil($wide / $acrossMm);

            return $within > 1 ? Vec\fill($within, $acrossMm) : [$wide];
        };

        return self::wrapped(Vec\flat_map($states, static fn (string $state): array => $item($state, 3.2)), $acrossMm)
            + self::wrapped([...Vec\flat_map($sections, static fn (string $name): array => $item($name, 8)), ...$item($proposed, -1.5)], $acrossMm);
    }

    /** @param list<float> $widths how many lines items of these widths take across a width, in millimetres, wrapping between them */
    private static function wrapped(array $widths, float $acrossMm): int
    {
        $lines = 1;
        $used = 0.0;

        foreach ($widths as $wide) {
            if ($used > 0 && $used + $wide > $acrossMm) {
                ++$lines;
                $used = 0.0;
            }

            $used += $wide;
        }

        return $lines;
    }

    /** How wide the legend and the foot set the text at 500, in millimetres. */
    private static function set(string $text): float
    {
        return InstrumentSans::medium($text, self::LEGEND_TYPE_PT) * self::PT_MM;
    }

    private static function size(float $widthMm, float $heightMm): string
    {
        return 'width: ' . self::mm($widthMm) . 'mm; height: ' . self::mm($heightMm) . 'mm;';
    }

    private static function mm(float $value): string
    {
        return Str\format_number($value, 2);
    }

    /** A neighbour's items, as the demo's aria-hidden grey: each svg drawn as a background, which the render service draws as an artifact. An svg it tags as a Figure inside the grey's opacity group never reaches the structure tree, and fails PDF/UA. */
    private static function unread(string $html): string
    {
        $svgs = Regex\replace_with($html, '~<svg class="([a-z]+)" (xmlns="[^"]+")(?: style="([^"]*)")? (viewBox="[^"]+")>(?:<title>[^<]*</title>)?(.*?)</svg>~', static fn (array $svg): string => '<span class="' . $svg[1] . '" style="' . ('' === $svg[3] ? '' : $svg[3] . ' ') . self::drawn('<svg ' . $svg[2] . ' ' . $svg[4] . '>' . $svg[5] . '</svg>') . ' background-size: 100% 100%; background-repeat: no-repeat;"></span>');

        return Regex\replace_with($svgs, '~<img class="outline" alt="[^"]*" style="([^"]*)" src="data:image/svg\+xml,([^"]*)">~', static fn (array $img): string => '<span class="outline" style="' . $img[1] . " background-image: url('data:image/svg+xml," . $img[2] . "'); background-size: 100% 100%; background-repeat: no-repeat;\"></span>");
    }

    private static function drawn(string ...$svgs): string
    {
        return 'background-image: ' . Str\join(Vec\map($svgs, static fn (string $svg): string => "url('data:image/svg+xml," . \rawurlencode($svg) . "')"), ', ') . ';';
    }

    private static function e(string $text): string
    {
        return Html\encode_special_characters($text);
    }

    private static function text(string $text): string
    {
        return InstrumentSans::html($text);
    }
}
