<?php

namespace App\Gateway;

use Carbon\Carbon;
use Closure;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Executes Supabase-style table queries (select/insert/update/upsert/delete) on MariaDB/MySQL,
 * enforcing TablePolicies (the ported RLS rules). One request in, one result out.
 */
final class Gateway
{
    public function __construct(private Access $access) {}

    /** @return array{data: mixed, count: ?int, error: ?array} */
    public function run(array $req): array
    {
        \App\Domain\Ctx::begin($this->access);
        try {
            return $this->dispatch($req);
        } catch (\App\Domain\DomainException $e) {
            $e = new GatewayException($e->getMessage(), $e->pgCode);
            return ['data' => null, 'count' => null, 'error' => ['message' => $e->getMessage(), 'code' => $e->pgCode, 'details' => null, 'hint' => null]];
        } catch (GatewayException $e) {
            return ['data' => null, 'count' => null, 'error' => ['message' => $e->getMessage(), 'code' => $e->pgCode, 'details' => $e->details, 'hint' => null]];
        }
    }

    private function dispatch(array $req): array
    {
        $table = (string) ($req['table'] ?? '');
        $meta = Schema::table($table);
        if (! $meta || ! TablePolicies::for($table)) {
            throw new GatewayException("relation \"public.$table\" does not exist", '42P01');
        }
        $action = (string) ($req['action'] ?? 'select');
        return match ($action) {
            'select' => $this->select($table, $req),
            'insert', 'upsert' => $this->insert($table, $req, $action === 'upsert'),
            'update' => $this->update($table, $req),
            'delete' => $this->delete($table, $req),
            default => throw new GatewayException("Unsupported action $action", 'PGRST100'),
        };
    }

    // ---------------------------------------------------------------- policies
    /** @return array{0: bool, 1: list<Closure>}  [unrestricted, scopes]; empty+false = deny */
    private function scopes(string $table, string $cmd): array
    {
        $scopes = [];
        foreach (TablePolicies::for($table)[$cmd] ?? [] as $p) {
            if ($p['roles'] !== 'public' && $p['roles'] !== $this->access->role()) {
                continue;
            }
            if ($p['using'] === null) {
                continue;
            }
            $r = ($p['using'])($this->access);
            if ($r === true) {
                return [true, []];
            }
            if ($r instanceof Closure) {
                $scopes[] = $r;
            }
        }
        return [false, $scopes];
    }

    private function applyScopes(Builder $q, string $table, string $cmd): bool
    {
        [$all, $scopes] = $this->scopes($table, $cmd);
        if ($all) {
            return true;
        }
        if (! $scopes) {
            return false;
        }
        $q->where(function ($w) use ($scopes) {
            foreach ($scopes as $s) {
                $w->orWhere(function ($x) use ($s) {
                    $s($x);
                });
            }
        });
        return true;
    }

    private function checkRow(string $table, string $cmd, array $row): bool
    {
        foreach (TablePolicies::for($table)[$cmd] ?? [] as $p) {
            if ($p['roles'] !== 'public' && $p['roles'] !== $this->access->role()) {
                continue;
            }
            if ($p['check'] !== null && ($p['check'])($this->access, $row)) {
                return true;
            }
        }
        return false;
    }

    // ---------------------------------------------------------------- filters
    private function col(string $table, string $col): string
    {
        if (! preg_match('/^\w+$/', $col) || Schema::kind($table, $col) === null || in_array($col, $this->hiddenFor($table), true)
            || ($table === 'site_settings' && $col === 'value' && ! $this->access->isStaff())) {
            throw new GatewayException("column $table.$col does not exist", '42703');
        }
        return "$table.$col";
    }

    private function in(string $table, string $col, mixed $v): mixed
    {
        $k = Schema::kind($table, $col);
        if ($v === null) {
            return null;
        }
        return match ($k) {
            'bool' => is_bool($v) ? (int) $v : (in_array($v, ['true', 't', '1', 1], true) ? 1 : 0),
            'datetime' => $this->dt($v),
            'json' => json_encode($v, JSON_UNESCAPED_UNICODE),
            default => is_bool($v) ? (int) $v : $v,
        };
    }

    private function dt(mixed $v): ?string
    {
        if ($v === null || $v === '') {
            return null;
        }
        try {
            return Carbon::parse((string) $v)->utc()->format('Y-m-d H:i:s.u');
        } catch (\Throwable) {
            throw new GatewayException("invalid input syntax for type timestamp: \"$v\"", '22007');
        }
    }

    private function applyFilter(Builder $q, string $table, string $col, string $op, mixed $val, bool $not = false): void
    {
        $c = $this->col($table, $col);
        $or = false;
        $not = $not;
        $w = function (string $method, ...$args) use ($q, $not) {
            $q->{$method}(...$args);
        };
        $val = is_array($val) && $op !== 'in' && $op !== 'contains' ? $val : $val;
        switch ($op) {
            case 'eq': $not ? $q->where($c, '<>', $this->in($table, $col, $val)) : $q->where($c, '=', $this->in($table, $col, $val)); break;
            case 'neq': $not ? $q->where($c, '=', $this->in($table, $col, $val)) : $q->where($c, '<>', $this->in($table, $col, $val)); break;
            case 'gt': $q->where($c, $not ? '<=' : '>', $this->in($table, $col, $val)); break;
            case 'gte': $q->where($c, $not ? '<' : '>=', $this->in($table, $col, $val)); break;
            case 'lt': $q->where($c, $not ? '>=' : '<', $this->in($table, $col, $val)); break;
            case 'lte': $q->where($c, $not ? '>' : '<=', $this->in($table, $col, $val)); break;
            case 'like': case 'ilike': $q->where($c, $not ? 'not like' : 'like', $val); break;
            case 'is':
                if ($val === null || $val === 'null') { $not ? $q->whereNotNull($c) : $q->whereNull($c); }
                else { $b = in_array($val, [true, 'true'], true) ? 1 : 0; $q->where($c, $not ? '<>' : '=', $b); }
                break;
            case 'in':
                $vals = array_map(fn ($x) => $this->in($table, $col, $x), (array) $val);
                $not ? $q->whereNotIn($c, $vals) : $q->whereIn($c, $vals);
                break;
            case 'contains':
                foreach ((array) $val as $item) {
                    $q->whereRaw(($not ? 'not ' : '') . 'json_contains(' . $c . ', ?)', [json_encode($item)]);
                }
                break;
            default: throw new GatewayException("Unsupported operator $op", 'PGRST100');
        }
    }

    /** PostgREST or() string: "a.eq.1,b.ilike.%x%" (flat, no nested and()). */
    private function applyOr(Builder $q, string $table, string $expr): void
    {
        $parts = array_filter(array_map('trim', explode(',', $expr)));
        $q->where(function ($w) use ($parts, $table) {
            foreach ($parts as $part) {
                if (! preg_match('/^(\w+)\.(not\.)?(\w+)\.(.*)$/s', $part, $m)) {
                    throw new GatewayException("unsupported or() condition: $part", 'PGRST100');
                }
                [, $col, $not, $op, $val] = $m;
                if ($op === 'in') { $val = array_map(fn ($x) => trim($x, '"'), explode(',', trim($val, '()'))); }
                if ($val === 'null') { $val = null; }
                $w->orWhere(function ($x) use ($table, $col, $op, $val, $not) {
                    $this->applyFilter($x, $table, $col, $op, $val, $not !== '');
                });
            }
        });
    }

    // ---------------------------------------------------------------- select
    private function select(string $table, array $req): array
    {
        $node = SelectParser::parse($req['select'] ?? '*');
        $q = DB::table($table);
        $this->applyScopes($q, $table, 'select') or $q->whereRaw('1 = 0');
        [$own, $embedFilters] = $this->splitFilters($node, (array) ($req['filters'] ?? []));
        foreach ($own as $f) {
            $this->applyFilter($q, $table, $f['col'], $f['op'], $f['val'] ?? null, (bool) ($f['not'] ?? false));
        }
        foreach ((array) ($req['or'] ?? []) as $expr) {
            $this->applyOr($q, $table, $expr);
        }
        $count = null;
        $wantCount = ($req['count'] ?? null) !== null;
        if ($wantCount) {
            $count = (clone $q)->count();
            if (! empty($req['head'])) {
                return ['data' => null, 'count' => $count, 'error' => null];
            }
        }
        [$ownOrder, $embedOrder] = $this->splitFilters($node, (array) ($req['order'] ?? []));
        $embedLimit = is_array($req['embedLimit'] ?? null) ? $req['embedLimit'] : [];
        foreach ($ownOrder as $o) {
            $c = $this->col($table, $o['col']);
            $dir = ($o['asc'] ?? true) ? 'asc' : 'desc';
            $nullsFirst = $o['nullsFirst'] ?? null;
            if ($nullsFirst !== null) {
                $q->orderByRaw("($c is null) " . ($nullsFirst ? 'desc' : 'asc'));
            }
            $q->orderBy($c, $dir);
        }
        if (isset($req['range']) && is_array($req['range'])) {
            $q->offset((int) $req['range'][0])->limit((int) $req['range'][1] - (int) $req['range'][0] + 1);
        } elseif (isset($req['limit'])) {
            $q->limit((int) $req['limit']);
        }
        $rows = $q->get()->map(fn ($r) => (array) $r)->all();
        $rows = array_map(fn ($r) => $this->castOut($table, $r), $rows);
        $rows = $this->loadEmbeds($table, $rows, $node, $embedFilters, $embedOrder, $embedLimit);
        $rows = array_map(fn ($r) => $this->project($r, $node), $rows);
        return $this->shape($rows, $req, $count);
    }

    /** Separate "alias.col" filters (apply to embeds) from own-column filters. */
    private function splitFilters(array $node, array $filters): array
    {
        $own = [];
        $emb = [];
        $aliases = array_column($node['embeds'], 'alias');
        foreach ($filters as $f) {
            if (str_contains($f['col'], '.')) {
                [$a, $rest] = explode('.', $f['col'], 2);
                if (in_array($a, $aliases, true)) {
                    $emb[$a][] = ['col' => $rest] + $f;
                    continue;
                }
            }
            $own[] = $f;
        }
        return [$own, $emb];
    }

    private function shape(array $rows, array $req, ?int $count): array
    {
        $single = $req['single'] ?? null;
        if ($single === 'single') {
            if (count($rows) !== 1) {
                throw new GatewayException('JSON object requested, multiple (or no) rows returned', 'PGRST116', 'The result contains ' . count($rows) . ' rows');
            }
            return ['data' => $rows[0], 'count' => $count, 'error' => null];
        }
        if ($single === 'maybe') {
            if (count($rows) > 1) {
                throw new GatewayException('JSON object requested, multiple (or no) rows returned', 'PGRST116', 'The result contains ' . count($rows) . ' rows');
            }
            return ['data' => $rows[0] ?? null, 'count' => $count, 'error' => null];
        }
        return ['data' => array_values($rows), 'count' => $count, 'error' => null];
    }

    // ---------------------------------------------------------------- embeds
    private function relation(string $parent, array $e): array
    {
        $pm = Schema::table($parent);
        $name = $e['name'];
        $hint = $e['hint'];
        if (Schema::table($name)) {
            $child = $name;
        } elseif (isset($pm['columns'][$name])) {
            $hint = $hint ?? $name;
            $child = null;
            foreach ($pm['fks'] as $fk) {
                if (in_array($name, $fk['cols'], true)) {
                    $child = $fk['ref'];
                }
            }
        } else {
            throw new GatewayException("Could not find a relationship between '$parent' and '$name'", 'PGRST200');
        }
        if (! $child) {
            throw new GatewayException("Could not find a relationship between '$parent' and '$name'", 'PGRST200');
        }
        $cands = [];
        foreach ($pm['fks'] as $fk) {  // parent -> child (many-to-one)
            if ($fk['ref'] === $child && (! $hint || in_array($hint, $fk['cols'], true))) {
                $cands[] = ['type' => 'one', 'child' => $child, 'pcol' => $fk['cols'][0], 'ccol' => $fk['refcols'][0]];
            }
        }
        foreach (Schema::table($child)['fks'] as $fk) {  // child -> parent (one-to-many)
            if ($fk['ref'] === $parent && (! $hint || in_array($hint, $fk['cols'], true))) {
                $unique = collect(Schema::table($child)['unique'])->contains(fn ($u) => $u === [$fk['cols'][0]]) || Schema::table($child)['pk'] === [$fk['cols'][0]];
                $cands[] = ['type' => $unique ? 'one' : 'many', 'child' => $child, 'pcol' => $fk['refcols'][0], 'ccol' => $fk['cols'][0]];
            }
        }
        if (! $cands) {
            throw new GatewayException("Could not find a relationship between '$parent' and '$name'", 'PGRST200');
        }
        return $cands[0];
    }

    /** @param array<string,list<array>> $embedOrder alias => order entries; @param array<string,int> $embedLimit "alias" or "alias.sub" => max rows per parent */
    private function loadEmbeds(string $table, array $rows, array $node, array $embedFilters, array $embedOrder = [], array $embedLimit = []): array
    {
        foreach ($node['embeds'] as $e) {
            $rel = $this->relation($table, $e);
            $keys = array_values(array_unique(array_filter(array_column($rows, $rel['pcol']), fn ($v) => $v !== null)));
            $child = $rel['child'];
            $byKey = [];
            if ($keys) {
                $q = DB::table($child);
                $this->applyScopes($q, $child, 'select') or $q->whereRaw('1 = 0');
                $q->whereIn("$child.{$rel['ccol']}", $keys);
                [$ownF, $subF] = $this->splitFilters($e['node'], $embedFilters[$e['alias']] ?? []);
                foreach ($ownF as $f) {
                    $this->applyFilter($q, $child, $f['col'], $f['op'], $f['val'] ?? null, (bool) ($f['not'] ?? false));
                }
                [$ownO, $subO] = $this->splitFilters($e['node'], $embedOrder[$e['alias']] ?? []);
                foreach ($ownO as $o) {
                    $c = $this->col($child, $o['col']);
                    if (($o['nullsFirst'] ?? null) !== null) {
                        $q->orderByRaw("($c is null) " . ($o['nullsFirst'] ? 'desc' : 'asc'));
                    }
                    $q->orderBy($c, ($o['asc'] ?? true) ? 'asc' : 'desc');
                }
                $subLimit = [];
                foreach ($embedLimit as $k => $n) {
                    if (str_starts_with((string) $k, $e['alias'] . '.')) { $subLimit[substr((string) $k, strlen($e['alias']) + 1)] = $n; }
                }
                $crow = array_map(fn ($r) => $this->castOut($child, (array) $r), $q->get()->all());
                $crow = $this->loadEmbeds($child, $crow, $e['node'], $subF, $subO, $subLimit);
                $max = isset($embedLimit[$e['alias']]) ? max(0, (int) $embedLimit[$e['alias']]) : null;
                foreach ($crow as $r) {
                    if ($max !== null && count($byKey[$r[$rel['ccol']]] ?? []) >= $max) { continue; }
                    $byKey[$r[$rel['ccol']]][] = $r;
                }
            }
            foreach ($rows as &$row) {
                $m = $byKey[$row[$rel['pcol']] ?? null] ?? [];
                $m = array_map(fn ($r) => $this->project($r, $e['node']), $m);
                $row['__e_' . $e['alias']] = $rel['type'] === 'one' ? ($m[0] ?? null) : array_values($m);
            }
            unset($row);
            if ($e['inner']) {
                $rows = array_values(array_filter($rows, fn ($r) => $rel['type'] === 'one' ? $r['__e_' . $e['alias']] !== null : ! empty($r['__e_' . $e['alias']])));
            }
        }
        return $rows;
    }

    /** Keep only requested columns, move embeds under their alias. */
    private function project(array $row, array $node): array
    {
        $out = [];
        $star = collect($node['cols'])->contains(fn ($c) => $c['name'] === '*');
        foreach ($row as $k => $v) {
            if (str_starts_with((string) $k, '__e_')) {
                continue;
            }
            if ($star) {
                $out[$k] = $v;
            }
        }
        foreach ($node['cols'] as $c) {
            if ($c['name'] !== '*' && array_key_exists($c['name'], $row)) {
                $out[$c['as']] = $row[$c['name']];
            }
        }
        foreach ($node['embeds'] as $e) {
            if (array_key_exists('__e_' . $e['alias'], $row)) {
                $out[$e['alias']] = $row['__e_' . $e['alias']];
            }
        }
        return $out;
    }

    // ---------------------------------------------------------------- casting
    /** Columns only staff may read or filter on (purchase cost). */
    public const STAFF_COLUMNS = ['products' => ['cost_price', 'extra_cost'], 'order_items' => ['cost_price', 'extra_cost'], 'product_reviews' => ['customer_phone']];

    private function hiddenFor(string $table): array
    {
        return isset(self::STAFF_COLUMNS[$table]) && ! $this->access->isStaff() ? self::STAFF_COLUMNS[$table] : [];
    }

    public function castOut(string $table, array $row): array
    {
        foreach ($this->hiddenFor($table) as $c) {
            unset($row[$c]);
        }
        $cols = Schema::table($table)['columns'];
        foreach ($row as $k => $v) {
            if ($v === null) {
                continue;
            }
            $row[$k] = match ($cols[$k] ?? null) {
                'bool' => (bool) $v,
                'int' => (int) $v,
                'float' => (float) $v == (int) (float) $v && abs((float) $v) < 1e15 ? (int) (float) $v : (float) $v,
                'datetime' => Carbon::parse($v, 'UTC')->format('Y-m-d\TH:i:s.uP'),
                'json' => is_string($v) ? json_decode($v, true) : $v,
                default => $v,
            };
        }
        if ($table === 'site_settings' && is_array($row['value'] ?? null) && ! $this->access->isStaff()) {
            $row['value'] = self::withoutSecrets($row['value']);
        }
        return $row;
    }

    /** Setting fields that are keys, tokens or passwords (an SMS API key, the Conversions API token, a payment key). */
    public const SECRET_FIELD = '/(api_?key|access_?token|secret|password|passwd|private_?key|(^|_)token)$/i';

    /** Visitors and resellers get public settings without any key / token / password in them. */
    public static function withoutSecrets(array $v): array
    {
        foreach ($v as $k => $x) {
            if (is_string($k) && preg_match(self::SECRET_FIELD, $k)) {
                unset($v[$k]);
            } elseif (is_array($x)) {
                $v[$k] = self::withoutSecrets($x);
            }
        }
        return $v;
    }

    private function castIn(string $table, array $row, bool $forInsert): array
    {
        $meta = Schema::table($table);
        $out = [];
        foreach ($row as $k => $v) {
            if (! isset($meta['columns'][$k])) {
                throw new GatewayException("Could not find the '$k' column of '$table' in the schema cache", 'PGRST204');
            }
            $out[$k] = $this->in($table, $k, $v);
        }
        if ($forInsert && count($meta['pk']) === 1 && ($meta['columns'][$meta['pk'][0]] ?? null) === 'uuid' && empty($out[$meta['pk'][0]])) {
            $out[$meta['pk'][0]] = (string) Str::uuid();
        }
        $now = now()->utc()->format('Y-m-d H:i:s.u');
        if ($forInsert) {
            foreach (['created_at', 'updated_at'] as $c) {
                if (isset($meta['columns'][$c]) && ! array_key_exists($c, $out) && ! in_array($c, $meta['nullable'], true)) {
                    $out[$c] = $now;
                }
            }
        } elseif (isset($meta['columns']['updated_at']) && ! array_key_exists('updated_at', $out)) {
            $out['updated_at'] = $now;
        }
        return $out;
    }

    // ---------------------------------------------------------------- writes
    private function fetchByPk(string $table, array $pkVals): ?array
    {
        $q = DB::table($table);
        foreach ($pkVals as $c => $v) {
            $q->where($c, $v);
        }
        $r = $q->first();
        return $r ? $this->castOut($table, (array) $r) : null;
    }

    private function returning(string $table, array $rows, array $req): array
    {
        $sel = $req['returning'] ?? null;
        if ($sel === null) {
            return ['data' => null, 'count' => null, 'error' => null];
        }
        $node = SelectParser::parse($sel);
        $rows = $this->loadEmbeds($table, $rows, $node, []);
        $rows = array_map(fn ($r) => $this->project($r, $node), $rows);
        return $this->shape($rows, $req, null);
    }

    private function insert(string $table, array $req, bool $upsert): array
    {
        $values = $req['values'] ?? [];
        $list = array_is_list($values) ? $values : [$values];
        $meta = Schema::table($table);
        $pk = $meta['pk'];
        $result = [];
        DB::transaction(function () use ($table, $list, $upsert, $req, $pk, &$result, $meta) {
            foreach ($list as $row) {
                $row = $this->castIn($table, (array) $row, true);
                $existing = null;
                if ($upsert) {
                    $on = $req['onConflict'] ? array_map('trim', explode(',', $req['onConflict'])) : $pk;
                    $q = DB::table($table);
                    foreach ($on as $c) {
                        if (array_key_exists($c, $row)) { $q->where($c, $row[$c]); } else { $q = null; break; }
                    }
                    $existing = $q ? $q->first() : null;
                }
                if ($existing) {
                    if (! empty($req['ignoreDuplicates'])) { continue; }
                    $existingArr = (array) $existing;
                    $uq = DB::table($table);
                    foreach ($pk as $c) { $uq->where($c, $existingArr[$c]); }
                    if (! $this->applyScopes($uq, $table, 'update')) {
                        throw new GatewayException("new row violates row-level security policy for table \"$table\"", '42501');
                    }
                    unset($row[$pk[0] ?? '']);
                    $id = []; foreach ($pk as $c) { $id[$c] = $existingArr[$c]; }
                    if (\App\Domain\Writer::update($table, $id, $row)) {
                        $new = $this->fetchByPk($table, $id);
                        if (! $this->checkRow($table, 'update', $new)) { throw new GatewayException("new row violates row-level security policy for table \"$table\"", '42501'); }
                        $result[] = $new;
                    }
                    continue;
                }
                try {
                    $written = \App\Domain\Writer::insert($table, $row);
                } catch (\Illuminate\Database\QueryException $e) {
                    throw $this->mapDbError($e, $table);
                }
                $id = [];
                foreach ($pk as $c) { $id[$c] = $written[$c] ?? $row[$c]; }
                $new = $pk ? $this->fetchByPk($table, $id) : $this->castOut($table, $row);
                if (! $new || ! $this->checkRow($table, 'insert', $new)) {
                    throw new GatewayException("new row violates row-level security policy for table \"$table\"", '42501');
                }
                $result[] = $new;
            }
        });
        return $this->returning($table, $result, $req);
    }

    private function writeQuery(string $table, array $req, string $cmd): Builder
    {
        $q = DB::table($table);
        if (! $this->applyScopes($q, $table, $cmd)) {
            $q->whereRaw('1 = 0');
        }
        $node = ['embeds' => [], 'cols' => []];
        foreach ((array) ($req['filters'] ?? []) as $f) {
            $this->applyFilter($q, $table, $f['col'], $f['op'], $f['val'] ?? null, (bool) ($f['not'] ?? false));
        }
        foreach ((array) ($req['or'] ?? []) as $expr) {
            $this->applyOr($q, $table, $expr);
        }
        return $q;
    }

    private function update(string $table, array $req): array
    {
        $pk = Schema::table($table)['pk'];
        $vals = $this->castIn($table, (array) ($req['values'] ?? []), false);
        $result = [];
        DB::transaction(function () use ($table, $req, $pk, $vals, &$result) {
            $ids = $this->writeQuery($table, $req, 'update')->get($pk ?: ['*'])->map(fn ($r) => (array) $r)->all();
            foreach ($ids as $id) {
                try {
                    \App\Domain\Writer::update($table, array_intersect_key($id, array_flip($pk)), $vals);
                } catch (\Illuminate\Database\QueryException $e) {
                    throw $this->mapDbError($e, $table);
                }
                $new = $this->fetchByPk($table, array_intersect_key($id, array_flip($pk)));
                if (! $new || ! $this->checkRow($table, 'update', $new)) {
                    throw new GatewayException("new row violates row-level security policy for table \"$table\"", '42501');
                }
                $result[] = $new;
            }
        });
        return $this->returning($table, $result, $req);
    }

    private function delete(string $table, array $req): array
    {
        $pk = Schema::table($table)['pk'];
        $result = [];
        DB::transaction(function () use ($table, $req, $pk, &$result) {
            $rows = $this->writeQuery($table, $req, 'delete')->get()->map(fn ($r) => $this->castOut($table, (array) $r))->all();
            foreach ($rows as $r) {
                try {
                    \App\Domain\Writer::delete($table, array_intersect_key($r, array_flip($pk)));
                } catch (\Illuminate\Database\QueryException $e) {
                    throw $this->mapDbError($e, $table);
                }
                $result[] = $r;
            }
        });
        return $this->returning($table, $result, $req);
    }

    private function mapDbError(\Illuminate\Database\QueryException $e, string $table): GatewayException
    {
        $code = (string) ($e->errorInfo[1] ?? '');
        $msg = $e->errorInfo[2] ?? $e->getMessage();
        if (in_array($code, ['1062', '19'], true) && str_contains($msg, 'nique')) {
            return new GatewayException("duplicate key value violates unique constraint on \"$table\"", '23505', $msg);
        }
        if (in_array($code, ['1451', '1452'], true)) {
            return new GatewayException("violates foreign key constraint on \"$table\"", '23503', $msg);
        }
        if (in_array($code, ['1048'], true) || str_contains($msg, 'NOT NULL')) {
            return new GatewayException("null value in column violates not-null constraint on \"$table\"", '23502', $msg);
        }
        throw $e;
    }
}
