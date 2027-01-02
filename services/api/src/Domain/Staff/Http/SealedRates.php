<?php

declare(strict_types=1);

namespace App\Domain\Staff\Http;

use App\Http\Input;
use Psl\Type;
use Symfony\Component\HttpFoundation\Request;

/** The check's `rates` a staff text's send hands back, so it is held at what the check showed (sc-148721); a send with no body prices it as it is held. `unpricedOnly` comes instead when the check found nobody but people with no price: their rows are to say why. */
final class SealedRates
{
    public static function unpricedOnly(Request $request): bool
    {
        return '' !== $request->getContent()
            && (Input::body($request, Type\shape(['unpricedOnly' => Type\optional(Type\bool())], true))['unpricedOnly'] ?? false);
    }

    public static function in(Request $request): ?string
    {
        if ('' === $request->getContent()) {
            return null;
        }

        return Input::body($request, Type\shape(['rates' => Type\optional(Type\nullable(Type\string()))], true))['rates'] ?? null;
    }
}
