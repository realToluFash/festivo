<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Messaging\Channel\EmailSender;
use App\Domain\Messaging\Mail\MemberEmailHtml;
use App\Domain\Messaging\Model\MailAttachment;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Tests\FunctionalTestCase;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Email;
use Symfony\Component\Mime\RawMessage;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

final class MemberEmailHtmlTest extends FunctionalTestCase
{
    private const string EXPORT = "Your export of Acme is ready\n\nIt downloads once, and only for you, signed in.\n\nDownload it: https://soirely.test/app/settings/data-and-control/export?download=abc";

    #[Test]
    public function oneLinkIsOneButtonWithItsLinesWordsAndAddress(): void
    {
        $html = $this->html(new RenderedNotification('Your export of Acme is ready', self::EXPORT));

        self::assertSame(1, \substr_count(Str\lowercase($html), 'class="button"'));
        self::assertStringContainsString('<a href="https://soirely.test/app/settings/data-and-control/export?download=abc"', $html);
        self::assertStringContainsString('>Download it</a>', $html);
        self::assertStringNotContainsString('Download it:', $html);
        self::assertSame(1, \substr_count($html, 'https://soirely.test/app/settings/data-and-control/export?download=abc'));
        self::assertStringContainsString('<h1 class="heading" style="margin:0 0 18px 0;font-family:Arial, Helvetica, sans-serif;font-size:26px;line-height:32px;font-weight:bold;', $html);
        self::assertStringContainsString('>Your export of Acme is ready</h1>', $html);
    }

    #[Test]
    public function aFirstLineThatIsNotTheSubjectIsAHeadingElementInTheParagraphLook(): void
    {
        $html = $this->html(new RenderedNotification('Your Soirely export is ready', "Votre export de l’organisation Acme est prêt et vous attend dans Soirely pendant sept jours.\n\nTéléchargez-le\u{a0}: https://soirely.test/export?download=abc"), 'fr');

        self::assertStringNotContainsString('class="heading"', $html);
        self::assertStringContainsString('<h1 style="margin:0 0 18px 0;font-family:Arial, Helvetica, sans-serif;font-size:16px;line-height:24px;font-weight:normal;', $html);
        self::assertStringContainsString('>Votre export de l’organisation Acme est prêt et vous attend dans Soirely pendant sept jours.</h1>', $html);
    }

    #[Test]
    public function aHeadingLineThatIsTheSubjectTakesTheHeadingLook(): void
    {
        $body = "Confirm your email address\n\nEnter this code in Soirely to show the address is yours.\n\n482913";
        $html = $this->html(new RenderedNotification('Confirm your email address', $body, code: '482913', headed: true));

        self::assertSame(1, \substr_count($html, '<h1'));
        self::assertStringContainsString('<h1 class="heading" style="margin:0 0 18px 0;font-family:Arial, Helvetica, sans-serif;font-size:26px;line-height:32px;font-weight:bold;', $html);
        self::assertStringContainsString('>Confirm your email address</h1>', $html);
    }

    #[Test]
    public function aFirstLineThatIsTheSubjectOfAnEmailWithNoHeadingLineTakesTheHeadingLook(): void
    {
        $body = "You have used 40 of your 50 events\n\nOpen Plan and billing: https://soirely.test/app/settings/plan-and-billing";
        $html = $this->html(new RenderedNotification('You have used 40 of your 50 events', $body));

        self::assertStringContainsString('<h1 class="heading" style="margin:0 0 18px 0;font-family:Arial, Helvetica, sans-serif;font-size:26px;line-height:32px;font-weight:bold;', $html);
        self::assertStringContainsString('>You have used 40 of your 50 events</h1>', $html);
    }

    #[Test]
    public function aBodySentenceFirstPreviewsThatSentence(): void
    {
        $sentence = 'Your export of Acme is ready, and it waits in Soirely for seven days.';
        $html = $this->html(new RenderedNotification('Your Soirely export is ready', $sentence . "\n\nDownload it: https://soirely.test/export?download=abc"));

        self::assertStringNotContainsString('class="heading"', $html);
        self::assertMatchesRegularExpression('/<div aria-hidden="true" style="display:none;[^"]*">' . \preg_quote($sentence, '/') . '&#847;/', $html);
        self::assertSame(2, \substr_count($html, $sentence));
    }

    #[Test]
    public function anEmailWhoseEveryLineIsItsSubjectOrItsHeadingLineHasNoPreview(): void
    {
        $html = $this->html(new RenderedNotification('Set a new Soirely password', "Set a new password\n\nSet a new Soirely password", headed: true));

        self::assertStringNotContainsString('aria-hidden', $html);
        self::assertStringContainsString('>Set a new password</h1>', $html);
    }

    #[Test]
    public function aFrenchLinkLosesTheSpaceBeforeItsColon(): void
    {
        $html = $this->html(new RenderedNotification('Avertissement', "Avertissement\n\n40 sur 50\n\nOuvrir Forfait et facturation\u{a0}: https://soirely.test/app/settings/plan-and-billing"), 'fr');

        self::assertStringContainsString('>Ouvrir Forfait et facturation</a>', $html);
        self::assertStringContainsString('class="button"', $html);
    }

    #[Test]
    public function twoLinksAreUnderlinedWordsInTheirOrderAndNoButton(): void
    {
        $body = "Your request was approved\n\nTwo-factor is off and every session has ended.\n\nSign in: https://soirely.test/sign-in\n\nThis wasn't me: https://soirely.test/not-me/abc\n\n" . $this->line('twoFactorRecovery.footer');
        $html = $this->html(new RenderedNotification('Your request was approved', $body));

        self::assertStringNotContainsString('class="button"', $html);
        $signIn = Str\search($html, '<a href="https://soirely.test/sign-in"');
        $notMe = Str\search($html, '<a href="https://soirely.test/not-me/abc"');
        self::assertNotNull($signIn);
        self::assertNotNull($notMe);
        self::assertLessThan($notMe, $signIn);
        self::assertStringContainsString('text-decoration:underline;', $html);
        self::assertStringContainsString('>Sign in</a>', $html);
        self::assertStringContainsString('>This wasn&apos;t me</a>', $html);
    }

    #[Test]
    public function theWhyLineSitsUnderTheCard(): void
    {
        $footer = $this->line('twoFactorRecovery.footer', 'es');
        $html = $this->html(new RenderedNotification('Solicitud aprobada', "Solicitud aprobada\n\nIniciar sesión: https://soirely.test/sign-in\n\n" . $footer), 'es');

        $footRow = Str\search($html, "</td></tr>\n<tr><td align=\"center\" style=\"padding:20px 8px 0 8px;text-align:center;\">");
        $foot = Str\search($html, \htmlspecialchars($footer, \ENT_QUOTES | \ENT_HTML5));
        self::assertNotNull($footRow);
        self::assertNotNull($foot);
        self::assertGreaterThan($footRow, $foot);
        self::assertSame(1, \substr_count($html, \htmlspecialchars($footer, \ENT_QUOTES | \ENT_HTML5)));
    }

    #[Test]
    public function anAddressOnALineOfItsOwnIsALinkNamedByTheAddress(): void
    {
        $url = 'https://soirely.test/app/settings/security';
        $body = Str\join(['Your sign-in rules changed', 'Owners of Acme changed how members sign in.', $url], "\n\n");
        $html = $this->html(new RenderedNotification('Your sign-in rules changed', $body));

        self::assertStringNotContainsString('class="button"', $html);
        self::assertStringContainsString('<a href="' . $url . '"', $html);
        self::assertStringContainsString('>' . $url . '</a>', $html);
        self::assertStringContainsString('padding:10px 0;', $html);
    }

    #[Test]
    public function aCodeIsALineOfItsOwnWithNoLink(): void
    {
        $body = "Confirm your email address\n\nEnter this code in Soirely to show the address is yours.\n\n482913\n\nIt works for 15 minutes, and only once.";
        $html = $this->html(new RenderedNotification('Confirm your email address', $body, code: '482913'));

        self::assertStringNotContainsString('<a ', $html);
        self::assertStringContainsString('font-variant-numeric:tabular-nums;letter-spacing:0.1em;', $html);
        self::assertMatchesRegularExpression('/>482913<\/p>/', $html);
    }

    #[Test]
    public function thePreviewIsTheFirstLineThatIsNotTheSubjectAndHiddenFromAScreenReader(): void
    {
        $body = "Confirm your email address\n\nEnter this code in Soirely to show the address is yours.\n\n482913";
        $html = $this->html(new RenderedNotification('Confirm your email address', $body, code: '482913'));

        self::assertMatchesRegularExpression('/<body[^>]*>\s*<div aria-hidden="true" style="display:none;[^"]*">Enter this code in Soirely to show the address is yours\.&#847;/', $html);
        self::assertSame(2, \substr_count($html, 'Enter this code in Soirely to show the address is yours.'));
    }

    #[Test]
    public function anEmailWhoseEveryLineIsItsSubjectHasNoPreview(): void
    {
        $html = $this->html(new RenderedNotification('Your request was turned down', 'Your request was turned down'));

        self::assertStringNotContainsString('aria-hidden', $html);
    }

    /** @return iterable<string, array{string}> */
    public static function locales(): iterable
    {
        yield 'en' => ['en'];
        yield 'es' => ['es'];
        yield 'fr' => ['fr'];
        yield 'pt' => ['pt'];
    }

    #[Test]
    #[DataProvider('locales')]
    public function theLangIsTheEmailsLanguage(string $locale): void
    {
        $html = $this->html(new RenderedNotification('Subject', self::EXPORT), $locale);

        self::assertStringContainsString('<html lang="' . $locale . '">', $html);
    }

    #[Test]
    public function itLoadsNothingAndEveryTableIsPresentation(): void
    {
        $html = $this->html(new RenderedNotification('Your export of Acme is ready', self::EXPORT));

        foreach (['<img', '<link', '@font-face', 'url(', 'prefers-color-scheme'] as $loads) {
            self::assertStringNotContainsString($loads, $html);
        }

        self::assertSame(\substr_count($html, '<table'), \substr_count($html, '<table role="presentation"'));
        self::assertStringContainsString('font-family:Arial, Helvetica, sans-serif;', $html);
    }

    #[Test]
    public function aMembersEmailGoesAsTextThenHtmlWithItsPlainTextUnchangedAndItsFile(): void
    {
        $sent = $this->send(NotificationAudienceKind::Person, new RenderedNotification(
            'Your invoice for £1,200 is due today',
            "Your invoice for £1,200 is due today\n\nHow to pay by bank transfer is on the invoice, attached.",
            unsubscribe: 'https://soirely.test/unsubscribe/abc',
            attachment: new MailAttachment('invoice-INV-1.pdf', 'application/pdf', '%PDF-1.7'),
        ));

        self::assertSame("Your invoice for £1,200 is due today\n\nHow to pay by bank transfer is on the invoice, attached.", $sent->getTextBody());
        self::assertStringContainsString('<h1 class="heading"', (string) $sent->getHtmlBody());
        self::assertSame('invoice-INV-1.pdf', $sent->getAttachments()[0]->getFilename());
        self::assertSame('<https://soirely.test/unsubscribe/abc>', $sent->getHeaders()->get('List-Unsubscribe')?->getBodyAsString());

        $mime = $sent->toString();
        $alternative = Type\shape([1 => Type\string()], true)->coerce(Regex\first_match($mime, '/multipart\/alternative; boundary=(\S+)/') ?? []);
        $textAt = Str\search($mime, 'Content-Type: text/plain');
        $htmlAt = Str\search($mime, 'Content-Type: text/html');
        self::assertNotSame('', $alternative[1]);
        self::assertNotNull($textAt);
        self::assertNotNull($htmlAt);
        self::assertLessThan($htmlAt, $textAt);
    }

    #[Test]
    public function aGuestsEmailStaysPlainText(): void
    {
        $sent = $this->send(NotificationAudienceKind::Guest, new RenderedNotification('A message from the hosts', "Hello\n\nRead it: https://soirely.test/g/abc"));

        self::assertNull($sent->getHtmlBody());
    }

    private function html(RenderedNotification $notification, string $locale = 'en'): string
    {
        return self::service(MemberEmailHtml::class)->of($notification, $locale);
    }

    private function line(string $key, string $locale = 'en'): string
    {
        return self::service(TranslatorInterface::class)->trans($key, [], 'emails', $locale);
    }

    private function send(NotificationAudienceKind $kind, RenderedNotification $notification): Email
    {
        $sent = null;
        $mailer = $this->createStub(MailerInterface::class);
        $mailer->method('send')->willReturnCallback(static function (RawMessage $message) use (&$sent): void {
            $sent = $message;
        });

        new EmailSender($mailer, 'hello@soirely.com', self::service(MemberEmailHtml::class))->send(
            Uuid::v7(),
            new Recipient($kind, Uuid::v7(), 'Ada', 'en', 'ada@example.com'),
            NotificationCategory::AccountSecurity,
            $notification,
        );

        return Type\instance_of(Email::class)->coerce($sent);
    }
}
