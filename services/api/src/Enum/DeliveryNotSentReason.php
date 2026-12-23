<?php

declare(strict_types=1);

namespace App\Enum;

/** Why a guest's email delivery never reached them (sc-3942), each shown to the host in words. */
enum DeliveryNotSentReason: string
{
    case NoAddress = 'no_address';
    case Bouncing = 'bouncing';
    case Complained = 'complained';
    /** The guest stopped this organisation's emails (sc-3969). */
    case Unsubscribed = 'unsubscribed';
    /** The guest stopped this organisation's texts or WhatsApp (sc-3969). */
    case OptedOut = 'opted_out';
    case SmsDestinationUnavailable = 'sms_destination_unavailable';
    /** The guest's number has no agreement to this organisation's WhatsApp in force (sc-110578). */
    case NoWhatsAppConsent = 'no_whatsapp_consent';
    case WhatsAppNoticeUnavailable = 'whatsapp_notice_unavailable';
    /** A United States number, while Meta approves the invitation only as marketing, which it delivers to no US number (sc-45251). */
    case UsNumber = 'us_number';
    case ProviderBlocked = 'provider_blocked';
    /** Held for credits 48 hours, or past the start of its event (sc-3946). */
    case TooLate = 'too_late';
    /** Too late, after waiting for credits: the one too-late text the host is told its credits ran out for (sc-4329). */
    case WaitedForCredits = 'waited_for_credits';
    /** Its credits were set aside 24 hours before it could go, and given back (sc-127811). */
    case StoppedAfter24Hours = 'stopped_after_24h';
    /** A shift notice's text found no credits, and is never queued to go late (sc-96965). */
    case NoCredits = 'no_credits';
    /** Twilio publishes no SMS price for the number's country, so no text is ever sent there (sc-148721). */
    case NoCountryPrice = 'no_country_price';
    /** A text or WhatsApp message never handed over for want of a price: SmsFailureReason's own word, so it reads as any other failed one (sc-148721, sc-149052). */
    case NoReasonGiven = 'no_reason_given';
    /** Soirely stopped the organisation's messages before it went (sc-156159), and it never goes later. */
    case MessagesStopped = 'messages_stopped';
    /** Out of retries. */
    case Failed = 'failed';
}
