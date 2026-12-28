<?php

namespace Tests\Feature;

use Tests\TestCase;

class DatabaseTimezoneTest extends TestCase
{
    /** A shared host's database runs on local time; without this, its default timestamps are 6 hours ahead. */
    public function test_database_sessions_use_utc(): void
    {
        $this->assertSame('+00:00', config('database.connections.mysql.timezone'));
        $this->assertSame('+00:00', config('database.connections.mariadb.timezone'));
    }
}
