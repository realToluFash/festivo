<?php

declare(strict_types=1);

namespace App\Tests\Traits;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\PhoneNumber;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\AccountOrigin;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Tests\Fixtures\OpenIdConnect\TestSigningKeys;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use stdClass;
use Symfony\Component\Clock\Clock;
use Symfony\Component\Mime\Email;

/** @phpstan-require-extends \App\Tests\ApiTestCase */
trait DeletesAccounts
{
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string ADDRESS = 'folake@ire.events';

    private const string NUMBER = '+447400123456';

    private User $user;

    /** @return array<string, mixed> */
    private function accept(?string $code = null): array
    {
        return $this->as('POST', '/api/account/deletion', ['proof' => $this->proof($code)]);
    }

    private function proof(?string $code = null): string
    {
        $body = $this->as('POST', '/api/account/deletion/proof', ['password' => self::PASSWORD, ...null === $code ? [] : ['code' => $code]]);
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return Type\string()->coerce($body['proof']);
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        $user->getPrimaryEmailAddress()?->setVerifiedAt(new DateTimeImmutable());
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function phoneOnly(): User
    {
        $user = new User('Tobi', null, AccountOrigin::Staff);
        $user->markDetailsSaved();
        $phone = new PhoneNumber($user, self::NUMBER, true, 'GB');
        $phone->setVerifiedAt(new DateTimeImmutable());
        $user->addPhoneNumber($phone);
        self::em()->persist($user);
        self::em()->persist($phone);
        self::em()->flush();

        return $user;
    }

    private function organisation(): Organisation
    {
        $organisation = self::service(OrganisationFounder::class)->found($this->user, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();

        return $organisation;
    }

    private function join(Organisation $organisation, User $user, SeededRole $seeded): void
    {
        $organisation = self::em()->find(Organisation::class, $organisation->getId()) ?? self::fail('no organisation');
        $role = Type\instance_of(Role::class)->coerce(self::em()->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => $seeded]));
        self::em()->persist(new Membership($organisation, $user, $role, MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();
    }

    /** @return list<Email> */
    private function told(): array
    {
        return Vec\filter(
            Vec\map(self::getMailerMessages(), static fn (object $message): Email => Type\instance_of(Email::class)->coerce($message)),
            static fn (Email $mail): bool => 'Your Soirely account has been deleted' === $mail->getSubject(),
        );
    }

    /** @return list<string> every table with a row that has the text anywhere in it */
    private function tablesHolding(string $text): array
    {
        $tables = Type\vec(Type\string())->coerce($this->db()->fetchFirstColumn("SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' ORDER BY table_name"));

        return Vec\filter($tables, fn (string $table): bool => false !== $this->db()->fetchOne(Str\format('SELECT 1 FROM "%1$s" t WHERE t::text ILIKE :held LIMIT 1', $table), ['held' => '%' . $text . '%']));
    }

    /** @param array<string, mixed> $with */
    private function numberOf(string $sql, array $with = []): int
    {
        return Type\int()->coerce($this->db()->fetchOne($sql, $with));
    }

    private function db(): Connection
    {
        return self::em()->getConnection();
    }

    private function token(User $user): string
    {
        return self::service(JWTTokenManagerInterface::class)->create(Type\instance_of(User::class)->coerce(self::em()->find(User::class, $user->getId())));
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(string $method, string $path, ?array $body = null): array
    {
        return $this->send($method, $path, $body, $this->token($this->user));
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function send(string $method, string $path, ?array $body = null, #[SensitiveParameter] ?string $bearer = null): array
    {
        $this->client->request($method, $path, server: ['CONTENT_TYPE' => 'application/json', ...null === $bearer ? [] : ['HTTP_AUTHORIZATION' => 'Bearer ' . $bearer]], content: Json\encode($body ?? new stdClass()));
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }

    private function signed(string $provider, string $subject, string $email): string
    {
        $configured = static fn (string $name): string => Str\trim(Str\split(Type\string()->coerce($_SERVER[$name] ?? $_ENV[$name] ?? ''), ',')[0] ?? '');

        return self::service(TestSigningKeys::class)->sign([
            'iss' => $configured('OAUTH_' . $provider . '_ISSUERS'),
            'aud' => $configured('OAUTH_' . $provider . '_CLIENT_IDS'),
            'iat' => new Clock()->now()->modify('-1 minute'),
            'exp' => new Clock()->now()->modify('+1 hour'),
            'sub' => $subject,
            'email' => $email,
            'email_verified' => true,
        ]);
    }
}
