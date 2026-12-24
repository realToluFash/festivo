<?php

declare(strict_types=1);

namespace App\Enum;

/** Paddle's adjustment actions that move a pack's payment (developer.paddle.com, Adjustment entity). An early warning returns the money as a chargeback does. */
enum CreditPackAdjustmentAction: string
{
    case Refund = 'refund';
    case Chargeback = 'chargeback';
    case ChargebackWarning = 'chargeback_warning';
    case ChargebackReverse = 'chargeback_reverse';
    case ChargebackWarningReverse = 'chargeback_warning_reverse';

    public function isReinstatement(): bool
    {
        return self::ChargebackReverse === $this || self::ChargebackWarningReverse === $this;
    }

    public function isReversal(): bool
    {
        return self::Chargeback === $this || self::ChargebackWarning === $this;
    }
}
