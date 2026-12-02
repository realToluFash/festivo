<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use App\Enum\SupportPermission;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A Soirely account that may act for customers as staff, in one kind of action (epic 39); granted and revoked only from the console, audited. */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'support_grants')]
#[ORM\UniqueConstraint(name: 'uniq_support_grant_user_permission', columns: ['user_id', 'permission'])]
class SupportGrant
{
    use Timestampable;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $user;

    #[ORM\Column(type: Types::STRING, length: 20, enumType: SupportPermission::class)]
    private SupportPermission $permission;

    public function __construct(User $user, SupportPermission $permission)
    {
        $this->id = Uuid::v7();
        $this->user = $user;
        $this->permission = $permission;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getUser(): User
    {
        return $this->user;
    }

    public function getPermission(): SupportPermission
    {
        return $this->permission;
    }
}
