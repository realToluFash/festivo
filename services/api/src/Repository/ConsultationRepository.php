<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Consultation;
use App\Entity\Enquiry;
use App\Entity\Membership;
use App\Entity\Organisation;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<Consultation> */
final class ConsultationRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Consultation::class);
    }

    /** @return list<Consultation> earliest first */
    public function findOn(Enquiry $enquiry): array
    {
        return $this->findBy(['enquiry' => $enquiry], ['startsAt' => 'ASC', 'id' => 'ASC']);
    }

    public function findOneOn(Enquiry $enquiry, string $id): ?Consultation
    {
        return Uuid::isValid($id) ? $this->findOneBy(['enquiry' => $enquiry, 'id' => $id]) : null;
    }

    public function leadsOn(Enquiry $enquiry, Membership $membership): bool
    {
        return null !== $this->findOneBy(['enquiry' => $enquiry, 'ledBy' => $membership]);
    }

    /** @return list<Consultation> */
    public function findLedBy(Membership $membership): array
    {
        return Type\vec(Type\instance_of(Consultation::class))->coerce($this->createQueryBuilder('c')
            ->where('c.ledBy = :membership')
            ->andWhere('c.enquiry IS NOT NULL')
            ->setParameter('membership', $membership)
            ->getQuery()
            ->getResult());
    }

    /**
     * @param list<Enquiry> $enquiries
     *
     * @return array<string, Consultation> each one's Next, by enquiry id
     */
    public function nextOf(array $enquiries, DateTimeImmutable $now): array
    {
        if ([] === $enquiries) {
            return [];
        }

        $ahead = Type\vec(Type\instance_of(Consultation::class))->coerce($this->createQueryBuilder('c')
            ->where('c.enquiry IN (:enquiries)')
            ->andWhere('c.cancelledAt IS NULL')
            ->andWhere('c.startsAt > :now')
            ->setParameter('enquiries', $enquiries)
            ->setParameter('now', $now)
            ->orderBy('c.startsAt', 'ASC')
            ->addOrderBy('c.id', 'ASC')
            ->getQuery()
            ->getResult());

        $next = [];

        foreach ($ahead as $consultation) {
            $next[$consultation->getEnquiry()->getId()->toRfc4122()] ??= $consultation;
        }

        return $next;
    }

    /**
     * @param ?DateTimeImmutable $cancelledSince cancelled ones too, when cancelled after this; none when null
     *
     * @return list<Consultation> those on enquiries a Member is assigned or whose consultation they lead; every one for whoever manages. One whose enquiry was deleted is cancelled, and is its leader's.
     */
    public function findSeenBy(Organisation $organisation, Membership $membership, bool $manages, ?DateTimeImmutable $cancelledSince): array
    {
        $query = $this->createQueryBuilder('c')
            ->leftJoin('c.enquiry', 'e')
            ->where('c.organisation = :organisation')
            ->setParameter('organisation', $organisation)
            ->orderBy('c.startsAt', 'ASC')
            ->addOrderBy('c.id', 'ASC');

        if (null === $cancelledSince) {
            $query->andWhere('c.cancelledAt IS NULL');
        } else {
            $query->andWhere('c.cancelledAt IS NULL OR c.cancelledAt > :cancelledSince')->setParameter('cancelledSince', $cancelledSince);
        }

        if (!$manages) {
            $query->andWhere('e.assignedTo = :membership OR c.ledBy = :membership')->setParameter('membership', $membership);
        }

        return Type\vec(Type\instance_of(Consultation::class))->coerce($query->getQuery()->getResult());
    }
}
