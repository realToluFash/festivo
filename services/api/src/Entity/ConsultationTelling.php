<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\ConsultationTellWay;
use App\Enum\ConsultationTold;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** One press of a Tell {client} way (sc-37133), kept only to count use: no member, nothing of the client and no words. Nobody reads it in the product. */
#[ORM\Entity]
#[ORM\Table(name: 'consultation_tellings')]
#[ORM\Index(name: 'idx_consultation_telling_consultation', columns: ['consultation_id'])]
class ConsultationTelling
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Consultation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Consultation $consultation;

    #[ORM\Column(type: Types::STRING, length: 16, enumType: ConsultationTellWay::class)]
    private ConsultationTellWay $way;

    #[ORM\Column(type: Types::STRING, length: 16, enumType: ConsultationTold::class)]
    private ConsultationTold $told;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $pressedAt;

    public function __construct(Consultation $consultation, ConsultationTellWay $way, ConsultationTold $told, DateTimeImmutable $pressedAt)
    {
        $this->id = Uuid::v7();
        $this->consultation = $consultation;
        $this->way = $way;
        $this->told = $told;
        $this->pressedAt = $pressedAt;
    }

    public function getConsultation(): Consultation
    {
        return $this->consultation;
    }

    public function getWay(): ConsultationTellWay
    {
        return $this->way;
    }

    public function getTold(): ConsultationTold
    {
        return $this->told;
    }

    public function getPressedAt(): DateTimeImmutable
    {
        return $this->pressedAt;
    }
}
