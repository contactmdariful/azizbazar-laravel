<?php

namespace App\Gateway;

final class GatewayException extends \RuntimeException
{
    public function __construct(string $message, public readonly string $pgCode = 'PGRST000', public readonly ?string $details = null)
    {
        parent::__construct($message);
    }
}
