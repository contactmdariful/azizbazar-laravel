<?php

namespace App\Domain;

/** Equivalent of a Postgres RAISE EXCEPTION. */
final class DomainException extends \RuntimeException
{
    public function __construct(string $message, public readonly string $pgCode = 'P0001')
    {
        parent::__construct($message);
    }
}
