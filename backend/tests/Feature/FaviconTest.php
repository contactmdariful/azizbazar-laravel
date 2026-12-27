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

    public function test_publish_writes_the_saved_favicon_into_the_web_root_and_refreshes_on_save(): void
    {
        $root = sys_get_temp_dir() . '/azb-web-' . uniqid();
        mkdir($root);
        file_put_contents($root . '/favicon.png', 'DEFAULTPNG');
        $this->assertStringContainsString('default favicon.png', \App\Services\Favicon::publish($root));
        $this->assertSame('DEFAULTPNG', file_get_contents($root . '/favicon.ico'));

        Storage::fake('public');
        Storage::disk('public')->put('site-assets/fav.png', 'MYICON');
        $this->save('https://azizbazar.com/storage/site-assets/fav.png');
        // Saving branding through the normal write path refreshes the file (root remembered from deploy).
        \App\Domain\Writer::update('site_settings', ['id' => DB::table('site_settings')->where('key', 'site_info')->value('id')], ['value' => json_encode(['favicon_url' => 'https://azizbazar.com/storage/site-assets/fav.png', 'name_en' => 'Aziz Bazar'])]);
        $this->assertSame('MYICON', file_get_contents($root . '/favicon.ico'));
        array_map('unlink', glob($root . '/*')); rmdir($root);
    }
}
