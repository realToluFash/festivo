<?php

declare(strict_types=1);

namespace App\AI;

use App\AI\Model\Answer;
use App\AI\Model\Ask;
use App\AI\Model\ToolCall;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** The stand-in's draft of an event from an enquiry (sc-31233), so the local and QA stacks show one: each note's `venue: Civic Centre` lines, newest note first, quoted as they are written. */
final class ScriptedEnquiryDraft
{
    private const array LABELS = [
        'name' => 'name',
        'type' => 'type',
        'starts' => 'startsAt',
        'ends' => 'endsAt',
        'time zone' => 'timeZone',
        'venue' => 'venueName',
        'host' => 'host',
    ];

    private const array OPEN = ['startsAt' => 'the start time', 'venueName' => 'the venue'];

    public static function answer(Ask $ask): Answer
    {
        $enquiry = self::enquiry($ask->resourceContext ?? '');
        $fields = [];

        foreach ($enquiry['notes'] as $note) {
            foreach (Str\split($note['text'], "\n") as $line) {
                $found = Regex\first_match($line, '/^\s*(name|type|starts|ends|time zone|venue|host)\s*:\s*(\S.*?)\s*$/i');
                $field = null === $found ? null : self::LABELS[Str\lowercase($found[1])];

                if (null === $field || null === $found || Iter\contains_key($fields, $field)) {
                    continue;
                }

                $fields[$field] = ['field' => $field, 'value' => $found[2], 'noteId' => $note['id'], 'quote' => Str\trim($line)];
            }
        }

        return Answer::call(new ToolCall(
            name: 'propose_event',
            args: [
                'enquiryId' => $enquiry['id'],
                'fields' => Vec\values($fields),
                'stillToSettle' => Vec\values(Dict\diff_by_key(self::OPEN, $fields)),
            ],
            callId: 'scripted_' . Uuid::v4()->toRfc4122(),
        ));
    }

    /** @return array{id: string, notes: list<array{id: string, text: string}>} */
    private static function enquiry(string $section): array
    {
        $found = Regex\first_match($section, '/^soirely:\/\/enquiries\/([0-9a-f\-]{36})\n(\{.*?\n\})$/ms');

        if (null === $found) {
            return ['id' => '', 'notes' => []];
        }

        $read = Json\typed($found[2], Type\shape([
            'notes' => Type\vec(Type\shape(['id' => Type\string(), 'text' => Type\string()], true)),
        ], true));

        return ['id' => $found[1], 'notes' => Vec\map($read['notes'], static fn (array $note): array => ['id' => $note['id'], 'text' => $note['text']])];
    }
}
