<?php

namespace App\Console\Commands;

use App\Services\Alerts;
use Illuminate\Console\Command;

class StockAlert extends Command
{
    protected $signature = 'stock:alert';
    protected $description = 'Send the low-stock SMS alert (if enabled in settings)';

    public function handle(): int { $this->info(json_encode(Alerts::lowStock()['body'])); return self::SUCCESS; }
}
