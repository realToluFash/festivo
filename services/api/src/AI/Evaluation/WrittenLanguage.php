<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Regex;
use Psl\Str;
use Psl\Vec;

/** Which of the product's languages a text is written in, from the words of each it uses. */
final readonly class WrittenLanguage
{
    /** A word two languages share is listed under both: under one alone it would count as evidence against the other. */
    private const array WORDS = [
        'en' => "'s 't 're 've 'll 'd 'm isn aren wasn hasn haven doesn don didn won the a an and or but is are was were be been being has have had do does did not no yes yet still of to in on at by from for with about before after until than then so if as"
            . ' it its this that these those there here i you your we our they their them he she his her who what when where which how many much more all any some none nobody one two three'
            . ' can could will would should may might must need only also already now called named held takes starts ends runs'
            . ' event party wedding birthday guest guests group groups table tables seat seats seated reply replies replied coming invited venue city country date day time today tomorrow'
            . ' draft live published cancelled confirmed maybe'
            . ' january february march april june july august september october november december monday tuesday wednesday thursday friday saturday sunday',
        'es' => 'el la los las lo le les un una unos unas y e o u pero es son está están ser era fue fueron será serán ha han he has hay tiene tienen no sí aún todavía ya de del al a en por para con sin sobre entre hasta desde'
            . ' que qué como cómo cuando cuándo donde dónde quien quién cual cuál se su sus tu tus te me nos mi este esta esto estos estas ese esa eso muy más menos todo todos toda todas ninguno ninguna nadie algún uno dos tres'
            . ' puede pueden puedes debe llama llaman celebra empieza termina sigue solo también ahora'
            . ' evento fiesta boda cumpleaños invitado invitados invitada grupo grupos mesa mesas asiento respuesta respuestas respondido responder viene vienen confirmado lugar ciudad país fecha día hora hoy mañana'
            . ' borrador publicado publicada cancelado quizás'
            . ' enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre lunes martes miércoles jueves viernes sábado domingo',
        'fr' => "c' d' j' l' m' n' s' t' qu' jusqu' lorsqu' puisqu' le la les un une des du de et ou mais est sont être était sera seront a à ont ai as avez avons y en au aux par pour avec sans sur dans entre chez vers depuis jusque"
            . ' ne pas non oui encore toujours déjà plus moins que qui quoi comment quand où quel quelle se sa son ses si ce cet cette ces il elle ils elles on nous vous votre vos notre leur leurs tu te me mon tout tous toute toutes aucun aucune personne deux trois'
            . ' peut peuvent pouvez doit appelle nomme commence termine reste aussi maintenant'
            . ' événement évènement fête mariage anniversaire invité invités invitée groupe groupes table tables place places réponse réponses répondu répondre vient viennent confirmé lieu ville pays date jour heure demain'
            . ' brouillon publié publiée annulé'
            . ' janvier février mars avril mai juin juillet août septembre octobre novembre décembre lundi mardi mercredi jeudi vendredi samedi dimanche',
        'pt' => 'o a os as um uma uns umas e ou mas é são está estão ser era foi foram será serão há tem têm não sim ainda já de do da dos das ao aos à às em no na nos nas num numa por pelo pela para com sem sobre entre até desde'
            . ' que como quando onde quem qual quais quantos se seu sua seus suas me te você vocês este esta isto esse essa isso muito mais menos todo todos toda todas nenhum nenhuma ninguém algum um dois duas três'
            . ' pode podem deve chama chamam começa termina continua só também agora'
            . ' evento festa casamento aniversário convidado convidados convidada grupo grupos mesa mesas lugar resposta respostas respondeu responderam responder vem vêm confirmado confirmados local cidade país data dia hora hoje amanhã'
            . ' rascunho publicado publicada cancelado talvez'
            . ' janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro segunda terça quarta quinta sexta feira sábado domingo',
    ];

    /** A French elision and an English contraction are each a word of their own, because in a short answer they can be the only evidence. */
    private const string WORD = "/(?<!\p{L})(?:[cdjlmnst]|(?:jusq|lorsq|puisq|q)u)'|'(?:s|t|re|ve|ll|d|m)(?!\p{L})|\p{L}+/u";

    /** One word in this many has to be the language's: German, say, shares "in" with English, and the committed answers are all above one in two. */
    private const int ONE_WORD_IN = 4;

    /** The one language more of the text's words belong to than to any other, or null when there is none. */
    public static function of(string $text): ?string
    {
        $words = Vec\map(Regex\every_match(Str\lowercase(Str\replace($text, '’', "'")), self::WORD) ?? [], static fn (array $match): string => $match[0]);
        $scores = Dict\map(self::WORDS, static function (string $listed) use ($words): int {
            $known = Str\split($listed, ' ');

            return Iter\count(Vec\filter($words, static fn (string $word): bool => Iter\contains($known, $word)));
        });
        $best = Math\max(Vec\values($scores));
        $leaders = Vec\keys(Dict\filter($scores, static fn (int $score): bool => $score === $best));

        return $best > 0 && $best * self::ONE_WORD_IN >= Iter\count($words) && 1 === Iter\count($leaders) ? $leaders[0] : null;
    }
}
