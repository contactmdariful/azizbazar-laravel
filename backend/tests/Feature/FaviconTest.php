<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

/** /favicon.ico always shows the favicon saved in Settings → Branding. */
class FaviconTest extends TestCase
{
    use RefreshDatabase;

    private function save(?string $url): void
    {
        DB::table('site_settings')->updateOrInsert(['key' => 'site_info'], ['id' => (string) Str::uuid(), 'value' => json_encode(['name_en' => 'Aziz Bazar', 'favicon_url' => $url])]);
    }

    public function test_default_saved_file_and_external_url(): void
    {
        $this->get('/favicon.ico')->assertRedirect('/favicon.png');

        Storage::fake('public');
        Storage::disk('public')->put('site-assets/fav.png', 'PNGDATA');
        $this->save('https://azizbazar.com/storage/site-assets/fav.png');
        $r = $this->get('/favicon.ico')->assertOk();
        $this->assertSame('PNGDATA', $r->getContent());

        $this->save('https://cdn.example.com/icon.png');
        $this->get('/favicon.ico')->assertRedirect('https://cdn.example.com/icon.png');
    }
}
