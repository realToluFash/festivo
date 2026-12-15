<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Domain\Messaging\Sms\Model\SmsPreview;
use App\Entity\Event;
use App\Entity\Guest;

interface BeforeYouComeNoticeInterface
{
    public const string TYPE = 'guests.before_you_come';

    public const string ID = 'before-you-come';

    public const string RECOVERY = 'recovery';

    public function smsPreview(Event $event, Guest $guest, string $locale): ?SmsPreview;
}
