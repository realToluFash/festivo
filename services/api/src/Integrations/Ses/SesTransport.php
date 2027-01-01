<?php

declare(strict_types=1);

namespace App\Integrations\Ses;

use App\Enum\MailStream;
use AsyncAws\Core\Exception\Exception as AwsException;
use AsyncAws\Core\Exception\Http\HttpException;
use AsyncAws\Core\Exception\Http\NetworkException;
use AsyncAws\Ses\SesClient;
use AsyncAws\Ses\ValueObject\MessageTag;
use Psl\Str;
use Psl\Vec;
use Psr\EventDispatcher\EventDispatcherInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\Mailer\Exception\TransportException;
use Symfony\Component\Mailer\Header\MetadataHeader;
use Symfony\Component\Mailer\SentMessage;
use Symfony\Component\Mailer\Transport\AbstractTransport;
use Symfony\Component\Mime\Address;
use Symfony\Component\Mime\Message;

/** Sends each email on its stream's configuration set, tagged with its delivery's id (sc-218916). Ours rather than Symfony's bridge, which sends an email that names no set, and puts SES's own words, which can name the address, in the failure a delivery keeps. */
final class SesTransport extends AbstractTransport
{
    public function __construct(
        private readonly SesClient $sesClient,
        ?EventDispatcherInterface $dispatcher = null,
        ?LoggerInterface $logger = null,
    ) {
        parent::__construct($dispatcher, $logger);
    }

    public function __toString(): string
    {
        return 'ses+api://' . SesAccount::REGION;
    }

    protected function doSend(SentMessage $message): void
    {
        $email = $message->getOriginalMessage();
        $stream = $email instanceof Message ? MailStream::tryFrom($email->getHeaders()->get(MailStream::HEADER)?->getBodyAsString() ?? '') : null;

        if (!$email instanceof Message || null === $stream) {
            throw new TransportException('The email names no stream, so it has no configuration set to go on.');
        }

        $email = clone $email;
        $headers = $email->getHeaders();
        $headers->remove(MailStream::HEADER);
        $tags = [];

        foreach (Vec\values($headers->all()) as $header) {
            if ($header instanceof MetadataHeader) {
                $tags[$header->getKey()] = $header->getValue();
                $headers->remove($header->getName());
            }
        }

        try {
            $result = $this->sesClient->sendEmail([
                'Destination' => ['ToAddresses' => Vec\map($message->getEnvelope()->getRecipients(), static fn (Address $address): string => $address->getEncodedAddress())],
                'Content' => ['Raw' => ['Data' => $email->toString()]],
                'ConfigurationSetName' => $stream->value,
                'EmailTags' => Vec\map_with_key($tags, static fn (string $name, string $value): MessageTag => new MessageTag(['Name' => $name, 'Value' => $value])),
            ]);
            $message->setMessageId($result->getMessageId() ?? throw new TransportException('SES answered with no message id.'));
        } catch (HttpException $refused) {
            // SES's own words can name the address.
            throw $this->failure(Str\format('SES refused the email: %s.', $refused->getAwsCode() ?? 'no code'), $refused->getResponse()->getStatusCode());
        } catch (NetworkException) {
            throw $this->failure('SES could not be reached.');
        } catch (AwsException $failed) {
            throw $this->failure(Str\format('SES could not take the email: %s.', $failed::class));
        }
    }

    private function failure(string $reason, int $status = 0): TransportException
    {
        $this->getLogger()->error($reason, ['status' => $status]);

        return new TransportException($reason, $status);
    }
}
