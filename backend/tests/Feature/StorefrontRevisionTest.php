<?php

namespace Tests\Feature;

use App\Gateway\Access;
use App\Gateway\Gateway;
use App\Services\StorefrontRevision;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class StorefrontRevisionTest extends TestCase
{
    use RefreshDatabase;

    private function rev(): int
    {
        return (int) DB::table('storefront_revision')->where('id', 1)->value('rev');
    }

    public function test_public_changes_bump_the_number_once_and_visitors_can_read_it(): void
    {
        StorefrontRevision::flush();
        $start = $this->rev();
        DB::table('banners')->insert(['id' => (string) Str::uuid(), 'title_en' => 'A', 'image_url' => 'x.jpg', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('banners')->update(['title_en' => 'B']);
        StorefrontRevision::flush();
        $this->assertSame($start + 1, $this->rev());

        $row = (new Gateway(new Access(null)))->run(['table' => 'storefront_revision', 'action' => 'select', 'select' => 'rev',
            'filters' => [['col' => 'id', 'op' => 'eq', 'val' => 1]], 'single' => 'maybe']);
        $this->assertNull($row['error']);
        $this->assertSame($start + 1, $row['data']['rev']);
    }

    public function test_private_and_internal_writes_do_not_bump_it_and_visitors_cannot_write_it(): void
    {
        StorefrontRevision::flush();
        $start = $this->rev();
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'courier_rating_state', 'value' => '{}']);
        DB::table('contact_messages')->delete();
        StorefrontRevision::flush();
        $this->assertSame($start, $this->rev());

        (new Gateway(new Access(null)))->run(['table' => 'storefront_revision', 'action' => 'update', 'values' => ['rev' => 999],
            'filters' => [['col' => 'id', 'op' => 'eq', 'val' => 1]]]);
        $this->assertSame($start, $this->rev());
    }
}
