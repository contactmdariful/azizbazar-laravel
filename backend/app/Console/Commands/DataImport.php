<?php

namespace App\Console\Commands;

use Carbon\Carbon;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * One-way import of an NDJSON export of the old Supabase data. Full refresh: each table present in
 * the export is emptied and re-filled, so it can be re-run safely until cut-over.
 */
class DataImport extends Command
{
    protected $signature = 'data:import {dir : folder with <table>.ndjson files and _counts.json} {--only= : comma list of tables}';
    protected $description = 'Import the old Supabase export into this database (full refresh of the tables found)';

    private const SKIP = ['migrations', 'jobs', 'job_batches', 'failed_jobs', 'cache', 'cache_locks', 'sessions', 'personal_access_tokens', 'password_reset_tokens'];
    private const OLD_PUBLIC = 'https://anrlqqvuxfsktjwgzisj.supabase.co/storage/v1/object/public/';

    public function handle(): int
    {
        $dir = rtrim($this->argument('dir'), '/');
        $only = array_filter(explode(',', (string) $this->option('only')));
        $meta = json_decode(@file_get_contents("$dir/_counts.json") ?: '{}', true);
        $newBase = rtrim((string) config('app.url'), '/') . '/storage/';
        $bad = 0;

        DB::statement('SET FOREIGN_KEY_CHECKS=0');
        DB::statement("SET SESSION sql_mode=REPLACE(@@sql_mode,'STRICT_TRANS_TABLES','')");
        $files = glob("$dir/*.ndjson");
        sort($files);
        foreach ($files as $file) {
            $src = basename($file, '.ndjson');
            $table = $src === 'auth_users' ? 'users' : $src;
            if (in_array($table, self::SKIP, true) || ($only && ! in_array($table, $only, true))) { continue; }
            $cols = $this->columns($table);
            if (! $cols) { $this->line("SKIP $src: no such table here"); continue; }
            $json = $this->jsonColumns($table);

            DB::table($table)->truncate();
            $n = 0; $failed = 0; $buf = []; $ignored = [];
            $fh = fopen($file, 'r');
            while (($line = fgets($fh)) !== false) {
                $line = trim($line);
                if ($line === '') { continue; }
                $row = json_decode($line, true);
                if (! is_array($row)) { $failed++; continue; }
                if ($src === 'auth_users') { $row = $this->mapUser($row); }
                $out = [];
                foreach ($row as $k => $v) {
                    if (! isset($cols[$k])) { $ignored[$k] = true; continue; }
                    $out[$k] = $this->convert($v, $cols[$k], isset($json[$k]), $newBase);
                }
                $buf[] = $out;
                if (count($buf) >= 400) { [$ok, $ko] = $this->flush($table, $buf); $n += $ok; $failed += $ko; $buf = []; }
            }
            fclose($fh);
            if ($buf) { [$ok, $ko] = $this->flush($table, $buf); $n += $ok; $failed += $ko; }

            $expect = $meta['counts'][$src] ?? null;
            $actual = DB::table($table)->count();
            $flag = ($expect !== null && $actual !== $expect) ? 'MISMATCH' : 'ok';
            if ($flag !== 'ok' || $failed) { $bad++; }
            $this->line(sprintf('%-34s source=%-6s imported=%-6s failed=%-4s %s%s', $table, $expect ?? '?', $actual, $failed, $flag, $ignored ? ' (unmapped columns: ' . implode(',', array_keys($ignored)) . ')' : ''));
        }
        DB::statement('SET FOREIGN_KEY_CHECKS=1');

        foreach (['orders_total_sum' => ['orders', 'sum(total)'], 'order_items_qty_sum' => ['order_items', 'sum(quantity)'], 'variants_stock_sum' => ['product_variants', 'sum(stock)']] as $k => [$t, $expr]) {
            $want = $meta['aggregates'][$k] ?? null;
            $have = DB::table($t)->selectRaw("coalesce($expr,0) as v")->value('v');
            $okAgg = $want !== null && abs((float) $want - (float) $have) < 0.005;
            if (! $okAgg) { $bad++; }
            $this->line(sprintf('check %-22s source=%s target=%s %s', $k, $want ?? '?', $have, $okAgg ? 'ok' : 'MISMATCH'));
        }
        $this->line($bad ? "IMPORT_PROBLEMS=$bad" : 'IMPORT_OK');
        return $bad ? 1 : 0;
    }

    private function columns(string $table): array
    {
        $r = DB::select('select COLUMN_NAME c, DATA_TYPE t from information_schema.COLUMNS where TABLE_SCHEMA = DATABASE() and TABLE_NAME = ?', [$table]);
        $o = [];
        foreach ($r as $x) { $o[$x->c] = strtolower($x->t); }
        return $o;
    }

    private function jsonColumns(string $table): array
    {
        $o = [];
        foreach (DB::select('select CHECK_CLAUSE c from information_schema.CHECK_CONSTRAINTS where CONSTRAINT_SCHEMA = DATABASE() and TABLE_NAME = ?', [$table]) as $x) {
            if (preg_match_all('/json_valid\(`?(\w+)`?\)/i', $x->c, $m)) { foreach ($m[1] as $c) { $o[$c] = true; } }
        }
        return $o;
    }

    private function mapUser(array $u): array
    {
        return [
            'id' => $u['id'], 'email' => $u['email'] ?? null, 'phone' => ($u['phone'] ?? '') !== '' ? $u['phone'] : null,
            'password' => $u['encrypted_password'] ?? null,
            'email_verified_at' => $u['email_confirmed_at'] ?? null, 'phone_verified_at' => $u['phone_confirmed_at'] ?? null,
            'app_metadata' => $u['raw_app_meta_data'] ?? null, 'user_metadata' => $u['raw_user_meta_data'] ?? null,
            'last_sign_in_at' => $u['last_sign_in_at'] ?? null, 'banned_until' => $u['banned_until'] ?? null,
            'created_at' => $u['created_at'] ?? null, 'updated_at' => $u['updated_at'] ?? null, 'deleted_at' => $u['deleted_at'] ?? null,
        ];
    }

    private function convert(mixed $v, string $type, bool $isJson, string $newBase): mixed
    {
        if ($v === null) { return null; }
        if ($isJson) { return str_replace([self::OLD_PUBLIC, str_replace('/', '\\/', self::OLD_PUBLIC)], $newBase, json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)); }
        if (is_array($v)) { $v = json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); }
        if (is_bool($v)) { return $v ? 1 : 0; }
        if (is_string($v)) {
            if (in_array($type, ['datetime', 'timestamp'], true)) { return Carbon::parse($v)->utc()->format('Y-m-d H:i:s.u'); }
            if ($type === 'date') { return substr($v, 0, 10); }
            if (str_contains($v, self::OLD_PUBLIC)) { $v = str_replace(self::OLD_PUBLIC, $newBase, $v); }
        }
        return $v;
    }

    /** @return array{0:int,1:int} inserted, failed */
    private function flush(string $table, array $rows): array
    {
        try {
            DB::table($table)->insert($rows);
            return [count($rows), 0];
        } catch (\Throwable) {
            $ok = 0; $ko = 0;
            foreach ($rows as $r) {
                try { DB::table($table)->insert([$r]); $ok++; } catch (\Throwable $e) {
                    $ko++; $this->warn("  $table row " . ($r['id'] ?? '?') . ': ' . substr(preg_replace('/\(SQL:.*/s', '', $e->getMessage()), 0, 160));
                }
            }
            return [$ok, $ko];
        }
    }
}
