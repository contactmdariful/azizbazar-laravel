<?php

namespace App\Console\Commands;

use App\Services\Alerts;
use Illuminate\Console\Command;

class CooldownNotify extends Command
{
    protected $signature = 'cooldown:notify';
    protected $description = 'Send pending order-limit cooldown SMS';

    public function handle(): int { $this->info(json_encode(Alerts::cooldown()['body'])); return self::SUCCESS; }
}
