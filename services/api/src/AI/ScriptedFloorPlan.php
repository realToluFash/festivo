<?php

declare(strict_types=1);

namespace App\AI;

use App\AI\Exception\AssistantFailed;
use App\AI\Model\Answer;
use App\AI\Model\Ask;
use App\AI\Model\ToolCall;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;

/** The stand-in's reading of a floor plan (sc-3996), since it sees no picture: one banquet room for any photo or PDF, or what a PDF's own comment line gives, `%soirely-room {…}` with propose_room's arguments, or `%soirely-nothing` for a file with nothing on it. */
final class ScriptedFloorPlan
{
    private const string ROOM = <<<'JSON'
        {
            "walls": [0, 0, 2000, 1200],
            "tables": [
                {"shape": "head", "x": 1000, "y": 330, "width": 240, "height": 76, "label": "Head table", "seatsWritten": 0, "chairsDrawn": 6},
                {"shape": "round", "x": 350, "y": 600, "width": 180, "height": 180, "label": "Table 1", "seatsWritten": 10, "chairsDrawn": 0},
                {"shape": "round", "x": 350, "y": 950, "width": 180, "height": 180, "label": "", "seatsWritten": 0, "chairsDrawn": 8},
                {"shape": "round", "x": 1650, "y": 600, "width": 180, "height": 180, "label": "Table 3", "seatsWritten": 0, "chairsDrawn": 0},
                {"shape": "square", "x": 1650, "y": 950, "width": 120, "height": 120, "label": "Table 4", "seatsWritten": 4, "chairsDrawn": 0},
                {"shape": "other", "x": 700, "y": 1050, "width": 180, "height": 120, "label": "Table 5", "seatsWritten": 8, "chairsDrawn": 0}
            ],
            "features": [
                {"kind": "stage", "shape": "rectangle", "x": 1000, "y": 110, "width": 600, "height": 200, "name": ""},
                {"kind": "dance_floor", "shape": "rectangle", "x": 1000, "y": 750, "width": 460, "height": 460, "name": ""},
                {"kind": "exit", "shape": "rectangle", "x": 1000, "y": 1195, "width": 160, "height": 20, "name": ""},
                {"kind": "area", "shape": "rectangle", "x": 120, "y": 120, "width": 200, "height": 200, "name": "Cloakroom"}
            ]
        }
        JSON;

    public static function answer(Ask $ask): Answer
    {
        $bytes = $ask->conversation[0]?->attachment?->bytes ?? throw new AssistantFailed('No floor plan came with the turn.');
        $script = Regex\first_match($bytes, '/^%soirely-(?<what>room|nothing)(?<args>.*)$/m', Regex\capture_groups(['what', 'args']));

        if ('nothing' === ($script['what'] ?? null)) {
            return Answer::text('I found no tables and no features on this file.');
        }

        $args = Str\trim($script['args'] ?? '');

        return Answer::call(new ToolCall(
            name: 'propose_room',
            args: Type\dict(Type\string(), Type\mixed())->coerce(Json\decode('' === $args ? self::ROOM : $args)),
            callId: 'scripted_call_1',
        ));
    }
}
