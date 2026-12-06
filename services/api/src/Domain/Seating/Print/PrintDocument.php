<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

enum PrintDocument: string
{
    case TableLists = 'table-lists';
    case TableCards = 'table-cards';
    case FloorPlan = 'floor-plan';
    case WhoSitsWhere = 'who-sits-where';
}
