<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class StorageTest extends TestCase
{
    use RefreshDatabase;

    private function login(string $email, ?string $role = null): array
    {
        $u = User::create(['email' => $email, 'password' => 'pass1234']);
        if ($role) { DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => $role]); }
        return [$u, ['Authorization' => 'Bearer ' . $this->postJson('/api/auth/login', ['email' => $email, 'password' => 'pass1234'])->json('data.session.access_token')]];
    }

    public function test_team_avatars_own_folder_or_admin(): void
    {
        Storage::fake('public');
        [$support, $supportH] = $this->login('sup@example.com', 'support');
        [, $adminH] = $this->login('admin@example.com', 'admin');
        $img = UploadedFile::fake()->image('a.jpg');

        // a staff member can upload their own avatar
        $this->post('/api/storage/team-avatars/upload', ['path' => "{$support->id}/avatar.jpg", 'file' => $img], $supportH)->assertOk();
        // but not into someone else's folder
        $this->post('/api/storage/team-avatars/upload', ['path' => 'someone-else/avatar.jpg', 'file' => UploadedFile::fake()->image('b.jpg')], $supportH)->assertStatus(403);
        // an admin (team.manage) can manage any staff member's avatar
        $this->post('/api/storage/team-avatars/upload', ['path' => "{$support->id}/avatar.jpg", 'file' => UploadedFile::fake()->image('c.jpg'), 'upsert' => 'true'], $adminH)->assertOk();
        // it's a public bucket: anyone can read it, even signed out
        $this->get("/storage/v1/object/public/team-avatars/{$support->id}/avatar.jpg")->assertOk();
    }

    public function test_reseller_store_logo_own_folder_public_images_only(): void
    {
        Storage::fake('public');
        [$u, $h] = $this->login('logo@example.com');
        // branding stays staff-only (this is what used to fail for resellers)
        $this->post('/api/storage/branding/upload', ['path' => 'reseller-stores/x.png', 'file' => UploadedFile::fake()->image('x.png')], $h)->assertStatus(403);
        $this->post('/api/storage/reseller-logos/upload', ['path' => "{$u->id}/store-logo-1.png", 'file' => UploadedFile::fake()->image('x.png')], $h)->assertOk();
        $this->get("/storage/v1/object/public/reseller-logos/{$u->id}/store-logo-1.png")->assertOk();
        $this->post('/api/storage/reseller-logos/upload', ['path' => 'other-user/store-logo.png', 'file' => UploadedFile::fake()->image('x.png')], $h)->assertStatus(403);
        $this->post('/api/storage/reseller-logos/upload', ['path' => "{$u->id}/page.html", 'file' => UploadedFile::fake()->create('page.html', 1)], $h)->assertStatus(403);
        $this->post('/api/storage/reseller-logos/upload', ['path' => "{$u->id}/big.png", 'file' => UploadedFile::fake()->image('big.png')->size(3000)], $h)->assertStatus(413);
        $this->post('/api/storage/reseller-logos/upload', ['path' => "{$u->id}/x.png", 'file' => UploadedFile::fake()->image('x.png')])->assertStatus(403);
    }

    public function test_buckets_follow_the_live_policies(): void
    {
        Storage::fake('public'); Storage::fake('local');
        [, $staff] = $this->login('s@example.com', 'super_admin');
        [$u, $reseller] = $this->login('r@example.com');
        $img = UploadedFile::fake()->image('a.jpg');
        // anonymous / non-staff cannot upload product images
        $this->post('/api/storage/product-images/upload', ['path' => 'x/a.jpg', 'file' => $img])->assertStatus(403);
        $this->post('/api/storage/product-images/upload', ['path' => 'x/a.jpg', 'file' => $img], $reseller)->assertStatus(403);
        $this->post('/api/storage/product-images/upload', ['path' => 'x/a.jpg', 'file' => $img], $staff)->assertOk();
        $this->post('/api/storage/product-images/upload', ['path' => 'x/a.jpg', 'file' => $img], $staff)->assertStatus(409);
        $this->post('/api/storage/product-images/upload', ['path' => 'x/a.jpg', 'file' => $img, 'upsert' => 'true'], $staff)->assertOk();
        $this->get('/storage/v1/object/public/product-images/x/a.jpg')->assertOk();
        $this->get('/storage/v1/object/public/reseller-avatars/x')->assertStatus(404);
        // reseller avatar: only own folder, private, signed URL works
        $this->post('/api/storage/reseller-avatars/upload', ['path' => "{$u->id}/me.png", 'file' => UploadedFile::fake()->image('me.png')], $reseller)->assertOk();
        $this->post('/api/storage/reseller-avatars/upload', ['path' => 'someone-else/me.png', 'file' => UploadedFile::fake()->image('me.png')], $reseller)->assertStatus(403);
        $url = $this->postJson('/api/storage/reseller-avatars/sign', ['path' => "{$u->id}/me.png"], $reseller)->assertOk()->json('signedURL');
        $this->get($url)->assertOk();
        $this->get(str_replace('sig=', 'sig=00', $url))->assertStatus(403);
        $this->postJson('/api/storage/return-inspections/sign', ['path' => 'a.jpg'], $reseller)->assertStatus(404);
        $this->assertCount(1, $this->postJson('/api/storage/product-images/list', ['path' => 'x'], $staff)->assertOk()->json());
        $this->postJson('/api/storage/product-images/remove', ['paths' => ['x/a.jpg']], $staff)->assertOk();
        $this->get('/storage/v1/object/public/product-images/x/a.jpg')->assertStatus(404);
    }

    public function test_product_description_images_bucket_is_staff_only_and_public_read(): void
    {
        Storage::fake('public');
        [, $staff] = $this->login('d@example.com', 'super_admin');
        [, $reseller] = $this->login('rd@example.com');
        $img = UploadedFile::fake()->image('d.jpg');

        $this->post('/api/storage/product-description-images/upload', ['path' => 'y/d.jpg', 'file' => $img])->assertStatus(403);
        $this->post('/api/storage/product-description-images/upload', ['path' => 'y/d.jpg', 'file' => $img], $reseller)->assertStatus(403);
        $this->post('/api/storage/product-description-images/upload', ['path' => 'y/d.jpg', 'file' => $img], $staff)->assertOk();
        $this->get('/storage/v1/object/public/product-description-images/y/d.jpg')->assertOk();
    }
}
