<?php

namespace App\Http\Controllers;

use App\Gateway\Access;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpFoundation\Response;

/**
 * Replacement for Supabase Storage (same bucket names, same access rules as the live storage.objects policies).
 * Public buckets are written under storage/app/public/<bucket> (served straight by the web server at /storage/<bucket>/...,
 * and also at /storage/v1/object/public/<bucket>/... so URLs that were saved with the old path shape keep working).
 */
class StorageController extends Controller
{
    /** bucket => [public, max bytes] */
    public const BUCKETS = [
        'product-images' => [true, null],
        'product-description-images' => [true, 8388608],
        'branding' => [true, null],
        'payment-screenshots' => [true, null],
        'team-avatars' => [true, 2097152],
        'reseller-avatars' => [false, 2097152],
        'reseller-logos' => [true, 2097152],
        'return-inspections' => [false, 8388608],
    ];
    private const IMG_EXT = ['jpg', 'jpeg', 'png', 'webp', 'heic'];

    private function access(Request $r): ?Access
    {
        $t = PersonalAccessToken::findToken((string) $r->bearerToken());
        if ($t && $t->can('access') && (! $t->expires_at || $t->expires_at->isFuture())) { return new Access($t->tokenable->getKey()); }
        return null;
    }

    private function disk(string $bucket)
    {
        return Storage::disk(self::BUCKETS[$bucket][0] ? 'public' : 'local');
    }

    private function rel(string $bucket, string $path): string
    {
        return $bucket . '/' . $path;
    }

    private function cleanPath(mixed $p): ?string
    {
        if (! is_string($p) || $p === '' || strlen($p) > 500 || str_contains($p, '..') || str_contains($p, "\0") || str_starts_with($p, '/')) { return null; }
        return $p;
    }

    private function firstFolder(string $path): string { return str_contains($path, '/') ? explode('/', $path)[0] : ''; }

    /** Mirrors the storage.objects RLS policies. $op: insert|update|delete|select */
    private function can(string $op, string $bucket, string $path, ?Access $a): bool
    {
        if (! $a) { return false; }
        $staff = $a->isStaff(); $mine = $this->firstFolder($path) === $a->userId;
        return match ($bucket) {
            'product-images', 'product-description-images', 'branding' => $staff,
            'payment-screenshots' => match ($op) { 'insert' => $mine && in_array(strtolower(pathinfo($path, PATHINFO_EXTENSION)), self::IMG_EXT, true), 'update' => false, default => $staff },
            'reseller-avatars' => $op === 'select' ? ($mine || $staff) : $mine,
            // reseller-logos: public read (shown on invoices/landing pages); a reseller writes only images in their own folder
            'reseller-logos' => match ($op) { 'select' => true, 'delete' => $mine || $staff, default => $mine && in_array(strtolower(pathinfo($path, PATHINFO_EXTENSION)), self::IMG_EXT, true) },
            // team-avatars: public read; write own avatar, or admin/super_admin manage anyone's (as the old storage policies allowed)
            'team-avatars' => $op === 'select' ? true : ($mine || $a->isTeamAdmin()),
            'return-inspections' => in_array($op, ['insert', 'select'], true) && $staff,
            default => false,
        };
    }

    private function err(string $m, int $s): JsonResponse { return response()->json(['error' => $m, 'message' => $m, 'statusCode' => (string) $s], $s); }

    public function upload(Request $r, string $bucket): JsonResponse
    {
        if (! isset(self::BUCKETS[$bucket])) { return $this->err('Bucket not found', 404); }
        $a = $this->access($r);
        $path = $this->cleanPath($r->input('path'));
        $file = $r->file('file');
        if (! $path || ! $file || ! $file->isValid()) { return $this->err('Invalid upload', 400); }
        $upsert = filter_var($r->input('upsert'), FILTER_VALIDATE_BOOLEAN);
        $disk = $this->disk($bucket); $rel = $this->rel($bucket, $path);
        $exists = $disk->exists($rel);
        if ($exists && ! $upsert) { return $this->err('The resource already exists', 409); }
        if (! $this->can($exists ? 'update' : 'insert', $bucket, $path, $a) || ($exists && ! $this->can('insert', $bucket, $path, $a))) { return $this->err('new row violates row-level security policy', 403); }
        $max = self::BUCKETS[$bucket][1];
        if ($max && $file->getSize() > $max) { return $this->err('The object exceeded the maximum allowed size', 413); }
        $disk->putFileAs(dirname($rel) === '.' ? '' : dirname($rel), $file, basename($rel));
        return response()->json(['path' => $path, 'Key' => $rel]);
    }

    public function remove(Request $r, string $bucket): JsonResponse
    {
        if (! isset(self::BUCKETS[$bucket])) { return $this->err('Bucket not found', 404); }
        $a = $this->access($r); $out = [];
        foreach ((array) $r->input('paths', []) as $p) {
            $p = $this->cleanPath($p);
            if ($p && $this->can('delete', $bucket, $p, $a) && $this->disk($bucket)->exists($this->rel($bucket, $p))) { $this->disk($bucket)->delete($this->rel($bucket, $p)); $out[] = ['name' => $p, 'bucket_id' => $bucket]; }
        }
        return response()->json($out);
    }

    public function list(Request $r, string $bucket): JsonResponse
    {
        if (! isset(self::BUCKETS[$bucket])) { return $this->err('Bucket not found', 404); }
        $a = $this->access($r);
        $prefix = trim((string) $r->input('path', ''), '/');
        if (str_contains($prefix, '..') || ! $this->can('select', $bucket, $prefix === '' ? 'x' : $prefix . '/x', $a) && ! ($bucket === 'reseller-avatars' && $a && $a->isStaff())) { return $this->err('Not allowed', 403); }
        $disk = $this->disk($bucket); $base = $bucket . ($prefix !== '' ? '/' . $prefix : '');
        $items = [];
        foreach ($disk->files($base) as $f) {
            $items[] = ['name' => basename($f), 'id' => md5($f), 'updated_at' => gmdate('c', $disk->lastModified($f)), 'created_at' => gmdate('c', $disk->lastModified($f)), 'metadata' => ['size' => $disk->size($f), 'mimetype' => $disk->mimeType($f)]];
        }
        foreach ($disk->directories($base) as $d) { $items[] = ['name' => basename($d), 'id' => null, 'updated_at' => null, 'created_at' => null, 'metadata' => null]; }
        $sort = $r->input('sortBy.column', 'name'); $desc = $r->input('sortBy.order') === 'desc';
        usort($items, fn ($x, $y) => ($desc ? -1 : 1) * strcmp((string) ($x[$sort] ?? ''), (string) ($y[$sort] ?? '')));
        $off = (int) $r->input('offset', 0); $lim = (int) $r->input('limit', 100);
        return response()->json(array_slice($items, $off, $lim ?: 100));
    }

    private function sig(string $bucket, string $path, int $exp): string
    {
        return hash_hmac('sha256', "$bucket|$path|$exp", (string) config('app.key'));
    }

    public function sign(Request $r, string $bucket): JsonResponse
    {
        if (! isset(self::BUCKETS[$bucket])) { return $this->err('Bucket not found', 404); }
        $p = $this->cleanPath($r->input('path'));
        if (! $p || ! $this->can('select', $bucket, $p, $this->access($r))) { return $this->err('Object not found', 404); }
        if (! $this->disk($bucket)->exists($this->rel($bucket, $p))) { return $this->err('Object not found', 404); }
        $exp = time() + max(1, min((int) $r->input('expiresIn', 3600), 604800));
        return response()->json(['signedURL' => url("/api/storage/signed/$bucket/" . implode('/', array_map('rawurlencode', explode('/', $p)))) . "?exp=$exp&sig=" . $this->sig($bucket, $p, $exp)]);
    }

    public function signed(Request $r, string $bucket, string $path): Response
    {
        $exp = (int) $r->query('exp');
        if (! isset(self::BUCKETS[$bucket]) || $exp < time() || ! hash_equals($this->sig($bucket, $path, $exp), (string) $r->query('sig'))) { abort(403); }
        return $this->stream($bucket, $path);
    }

    public function publicObject(string $bucket, string $path): Response
    {
        if (! (self::BUCKETS[$bucket][0] ?? false)) { abort(404); }
        return $this->stream($bucket, $path);
    }

    private function stream(string $bucket, string $path): Response
    {
        $p = $this->cleanPath($path);
        if (! $p || ! $this->disk($bucket)->exists($this->rel($bucket, $p))) { abort(404); }
        return $this->disk($bucket)->response($this->rel($bucket, $p), null, ['Cache-Control' => 'public, max-age=3600', 'X-Content-Type-Options' => 'nosniff']);
    }
}
