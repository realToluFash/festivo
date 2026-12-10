<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Model;

use Psl\Type;

final readonly class MailAttachment
{
    public function __construct(
        public string $name,
        public string $contentType,
        public string $content,
    ) {
    }

    /** @return array{name: string, contentType: string, content: string} as a payload holds it, the bytes in base64 */
    public function stored(): array
    {
        return ['name' => $this->name, 'contentType' => $this->contentType, 'content' => \base64_encode($this->content)];
    }

    public static function fromStored(mixed $stored): ?self
    {
        if (null === $stored) {
            return null;
        }

        $shape = Type\shape(['name' => Type\string(), 'contentType' => Type\string(), 'content' => Type\string()])->coerce($stored);

        return new self($shape['name'], $shape['contentType'], \base64_decode($shape['content'], true) ?: '');
    }
}
