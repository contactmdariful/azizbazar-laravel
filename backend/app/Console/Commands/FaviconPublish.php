<?php

namespace App\Console\Commands;

use App\Services\Favicon;
use Illuminate\Console\Command;

class FaviconPublish extends Command
{
    protected $signature = 'favicon:publish {root? : Web root folder (remembered for later saves)}';
    protected $description = 'Write the favicon saved in Settings to <web root>/favicon.ico';

    public function handle(): int
    {
        $this->line('FAVICON: ' . Favicon::publish($this->argument('root')));
        return self::SUCCESS;
    }
}
