<?php

namespace App\Console\Commands;

use App\Services\Courier\AutoSync;
use Illuminate\Console\Command;

class CourierSync extends Command
{
    protected $signature = 'courier:sync';
    protected $description = 'Poll courier APIs for active shipped orders (replaces the pg_cron courier-auto-sync job)';

    public function handle(): int
    {
        $r = AutoSync::run(false);
        $this->info(json_encode($r));
        return self::SUCCESS;
    }
}
