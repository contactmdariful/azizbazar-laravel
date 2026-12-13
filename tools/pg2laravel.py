#!/usr/bin/env python3
"""Generate Laravel migrations (MariaDB 11.4 / MySQL 8 compatible) from a Postgres catalog dump (schema only).
Usage: pg2laravel.py catalog.json out_migrations_dir report.md
Reads no data. Never connects to a database."""
import json, re, sys, os, collections

cat = json.load(open(sys.argv[1]))
OUT, REPORT = sys.argv[2], sys.argv[3]
os.makedirs(OUT, exist_ok=True)

SKIP_TABLES = {"cache", "cache_locks", "jobs", "job_batches", "failed_jobs", "sessions",
               "migrations", "password_reset_tokens", "users"}
notes = collections.defaultdict(list)

enums = {e["typname"]: e["labels"] for e in cat["enums"]}
cols = collections.defaultdict(list)
for c in cat["columns"]:
    cols[c["table_name"]].append(c)
cons = collections.defaultdict(list)
for c in cat["constraints"]:
    cons[c["tbl"].split(".")[-1].strip('"')].append(c)
idxs = collections.defaultdict(list)
for i in cat["indexes"]:
    idxs[i["tablename"]].append(i)

tables = sorted(t for t in cols if t not in SKIP_TABLES)
for t in sorted(set(cols) & SKIP_TABLES):
    notes["skipped_tables"].append(t)

def ref_table(name):
    n = name.replace('"', '')
    if n.startswith("auth.users"):
        return "users"
    return n.split(".")[-1]

def parse_index(d):
    """-> (is_unique, [cols], where) or None. ASC/DESC dropped; partial indexes become full indexes."""
    m = re.search(r"USING (\w+) \((.*?)\)(\s+WHERE (.*))?$", d)
    if not m or m.group(1) != "btree":
        return None
    cols_ = []
    for p in re.split(r",\s*", m.group(2)):
        p = re.sub(r"\s+(ASC|DESC)(\s+NULLS\s+(FIRST|LAST))?$", "", p.strip(), flags=re.I).strip().strip('"')
        if not re.fullmatch(r"[a-z_0-9]+", p):
            return None
        cols_.append(p)
    return ("UNIQUE INDEX" in d, cols_, m.group(4))

# ---- pass 1: key columns (need bounded text) ----
keycols = collections.defaultdict(set)
for t in tables:
    for c in cons[t]:
        if c["contype"] in ("p", "u", "f"):
            keycols[t].update(c["cols"])
        if c["contype"] == "f":
            keycols[ref_table(c["reftbl"])].update(c["refcols"])
    for i in idxs[t]:
        parts = parse_index(i["indexdef"])
        if parts:
            keycols[t].update(parts[1])

def php_str(s):
    return "'" + s.replace("\\", "\\\\").replace("'", "\\'") + "'"

def default_expr(c, kind):
    d = c["column_default"]
    if d is None:
        return None
    d = d.strip()
    if re.match(r"(now\(\)|CURRENT_TIMESTAMP|timezone\('utc'.*\)|\(now\(\) AT TIME ZONE.*\))", d, re.I) or d.lower().startswith("now()"):
        return ("current", None)
    if d.upper() == "CURRENT_DATE":
        return ("expr", "(CURRENT_DATE)")
    ma = re.fullmatch(r"ARRAY\[(.*)\](::[\w\[\]\s]+)?", d)
    if ma and ma.group(1).strip():
        items = re.findall(r"'((?:[^']|'')*)'", ma.group(1))
        return ("expr", "('" + json.dumps([i.replace("''", "'") for i in items]).replace("'", "''") + "')")
    if d.startswith("auth.uid("):
        return ("authuid", None)
    if d.startswith("nextval("):
        return ("serial", None)
    if "gen_random_uuid" in d or "uuid_generate" in d:
        return ("uuid", None)
    m = re.fullmatch(r"'(.*)'::[\w\s\[\]\.\"]+", d, re.S)
    if m:
        v = m.group(1).replace("''", "'")
        if kind in ("json",):
            return ("expr", "('" + v.replace("'", "''") + "')")
        if kind == "text":
            return ("expr", "('" + v.replace("'", "''") + "')")
        return ("lit", v)
    if re.fullmatch(r"-?\d+(\.\d+)?", d):
        return ("num", d)
    if d.lower() in ("true", "false"):
        return ("bool", d.lower())
    if re.fullmatch(r"ARRAY\[\]::[\w\[\]\s]+", d) or d in ("'{}'::jsonb", "'[]'::jsonb"):
        return ("expr", "('[]')")
    return ("unknown", d)

def col_line(t, c, pk_single, pk_cols):
    n, dt, udt = c["column_name"], c["data_type"], c["udt_name"]
    nullable = c["is_nullable"] == "YES"
    key = n in keycols[t]
    kind = "other"
    line = None
    L = c["character_maximum_length"]
    d = default_expr(c, "text")
    auto = False
    if dt == "uuid":
        line = f"$table->uuid({php_str(n)})"
    elif dt in ("text", "citext") or udt == "citext":
        line = f"$table->string({php_str(n)}, 255)" if key else f"$table->text({php_str(n)})"
        if key: notes["text_to_string255"].append(f"{t}.{n}")
        kind = "text" if not key else "string"
    elif dt in ("character varying", "character"):
        line = f"$table->string({php_str(n)}, {L})" if L else (f"$table->string({php_str(n)}, 255)" if key else f"$table->text({php_str(n)})")
        kind = "string" if (L or key) else "text"
    elif dt in ("integer", "smallint", "bigint"):
        is_serial = (c["column_default"] or "").startswith("nextval(") or c.get("is_identity") == "YES"
        if is_serial and pk_single == n:
            line = "$table->" + {"integer": "increments", "smallint": "smallIncrements", "bigint": "bigIncrements"}[dt] + f"({php_str(n)})"
            auto = True
        else:
            line = "$table->" + {"integer": "integer", "smallint": "smallInteger", "bigint": "bigInteger"}[dt] + f"({php_str(n)})"
            if is_serial:
                notes["serial_non_pk"].append(f"{t}.{n}")
        kind = "int"
    elif dt == "numeric":
        p, s = c["numeric_precision"], c["numeric_scale"]
        if p is None:
            p, s = 20, 6
            notes["numeric_without_precision"].append(f"{t}.{n}")
        line = f"$table->decimal({php_str(n)}, {p}, {s})"
        kind = "num"
    elif dt == "double precision":
        line = f"$table->double({php_str(n)})"; kind = "num"
    elif dt == "real":
        line = f"$table->float({php_str(n)})"; kind = "num"
    elif dt == "boolean":
        line = f"$table->boolean({php_str(n)})"; kind = "bool"
    elif dt.startswith("timestamp"):
        line = f"$table->dateTime({php_str(n)}, 6)"; kind = "ts"
    elif dt == "date":
        line = f"$table->date({php_str(n)})"
    elif dt.startswith("time"):
        line = f"$table->time({php_str(n)})"
    elif dt in ("jsonb", "json"):
        line = f"$table->json({php_str(n)})"; kind = "json"
    elif dt == "ARRAY":
        line = f"$table->json({php_str(n)})"; kind = "json"
        notes["array_to_json"].append(f"{t}.{n}")
    elif dt == "bytea":
        line = f"$table->binary({php_str(n)})"
    elif dt == "inet":
        line = f"$table->string({php_str(n)}, 45)"; kind = "string"
    elif dt == "USER-DEFINED" and udt in enums:
        vals = ", ".join(php_str(v) for v in enums[udt])
        line = f"$table->enum({php_str(n)}, [{vals}])"; kind = "enum"
    else:
        line = f"$table->text({php_str(n)})"
        notes["unknown_type_as_text"].append(f"{t}.{n} ({dt}/{udt})")
    if auto:
        return line + ";"
    if nullable:
        line += "->nullable()"
    de = default_expr(c, kind)
    if de:
        k, v = de
        if k == "current":
            line += "->useCurrent()"
        elif k == "authuid":
            notes["auth_uid_default_app_side"].append(f"{t}.{n}")
        elif k == "uuid":
            notes["uuid_default_app_side"].append(f"{t}.{n}")
        elif k == "lit":
            line += f"->default({php_str(v)})"
        elif k == "num":
            line += f"->default({v})"
        elif k == "bool":
            line += f"->default({v})"
        elif k == "expr":
            line += f"->default(DB::raw({php_str(v)}))"
        elif k == "unknown":
            notes["unported_defaults"].append(f"{t}.{n} = {v}")
    if pk_single == n:
        line += "->primary()"
    return line + ";"

fk_blocks = []
files = []
ts = 100
for t in tables:
    pks = [c for c in cons[t] if c["contype"] == "p"]
    pk_cols = pks[0]["cols"] if pks else []
    pk_single = pk_cols[0] if len(pk_cols) == 1 else None
    lines = [col_line(t, c, pk_single, pk_cols) for c in cols[t]]
    if len(pk_cols) > 1:
        lines.append("$table->primary([" + ", ".join(php_str(x) for x in pk_cols) + "]);")
    if not pks:
        notes["no_primary_key"].append(t)
    for c in cons[t]:
        if c["contype"] == "u":
            lines.append("$table->unique([" + ", ".join(php_str(x) for x in c["cols"]) + "]);")
        elif c["contype"] == "c":
            notes["check_constraints"].append(f"{t}: {c['def']}")
    uniq_cols = {tuple(c["cols"]) for c in cons[t] if c["contype"] in ("u", "p")}
    emitted = {("unique", tuple(c["cols"])) for c in cons[t] if c["contype"] == "u"}
    for i in idxs[t]:
        d = i["indexdef"]
        pi = parse_index(d)
        if not pi:
            notes["unported_indexes"].append(f"{t}: {d}"); continue
        is_u, parts, where = pi
        if tuple(parts) in uniq_cols and is_u and not where:
            continue
        if where:
            only_notnull = re.fullmatch(r"\(?\(?\w+ IS NOT NULL\)?\)?", where.strip())
            if is_u and not only_notnull:
                notes["partial_unique_needs_app_rule"].append(f"{t}: {d}")
                is_u = False
            elif is_u:
                notes["partial_unique_not_null_as_plain_unique"].append(f"{t}: {d}")
            else:
                notes["partial_index_as_full_index"].append(f"{t}: {d}")
        kw = "unique" if is_u else "index"
        sig = (kw, tuple(parts))
        if sig in emitted or ("unique", tuple(parts)) in emitted:
            notes["duplicate_index_skipped"].append(f"{t}: {d}"); continue
        emitted.add(sig)
        lines.append(f"$table->{kw}([" + ", ".join(php_str(x) for x in parts) + "]);")
    for c in cons[t]:
        if c["contype"] == "f":
            rt = ref_table(c["reftbl"])
            if rt in SKIP_TABLES and rt != "users":
                notes["fk_to_skipped"].append(f"{t} -> {rt}"); continue
            act = {"c": "cascade", "n": "set null", "r": "restrict", "a": "restrict", "d": "set null"}
            od, ou = act.get(c["deltype"], "restrict"), act.get(c["updtype"], "restrict")
            if c["deltype"] == "d": notes["fk_set_default"].append(f"{t}.{c['conname']}")
            fk_blocks.append((t, f"""            $table->foreign([{", ".join(php_str(x) for x in c["cols"])}])->references([{", ".join(php_str(x) for x in c["refcols"])}])->on({php_str(rt)})->onDelete({php_str(od)})->onUpdate({php_str(ou)});"""))
    ts += 1
    body = "\n".join("            " + l for l in lines)
    name = f"2026_12_14_{ts:06d}_create_{t}_table.php"
    files.append(name)
    open(os.path.join(OUT, name), "w").write(f"""<?php

use Illuminate\\Database\\Migrations\\Migration;
use Illuminate\\Database\\Schema\\Blueprint;
use Illuminate\\Support\\Facades\\DB;
use Illuminate\\Support\\Facades\\Schema;

// Generated from the live schema by tools/pg2laravel.py (schema only, no data).
return new class extends Migration
{{
    public function up(): void
    {{
        Schema::create({php_str(t)}, function (Blueprint $table) {{
{body}
        }});
    }}

    public function down(): void
    {{
        Schema::dropIfExists({php_str(t)});
    }}
}};
""")
by_t = collections.defaultdict(list)
for t, b in fk_blocks:
    by_t[t].append(b)
fk_body = "\n".join(f"        Schema::table({php_str(t)}, function (Blueprint $table) {{\n" + "\n".join(bs) + "\n        });" for t, bs in sorted(by_t.items()))
open(os.path.join(OUT, "2026_12_14_900000_add_foreign_keys.php"), "w").write(f"""<?php

use Illuminate\\Database\\Migrations\\Migration;
use Illuminate\\Database\\Schema\\Blueprint;
use Illuminate\\Support\\Facades\\Schema;

// Foreign keys are added after all tables exist (avoids ordering problems).
return new class extends Migration
{{
    public function up(): void
    {{
{fk_body}
    }}

    public function down(): void
    {{
    }}
}};
""")
with open(REPORT, "w") as r:
    r.write(f"# Schema conversion report\n\nTables converted: {len(tables)}; foreign keys: {len(fk_blocks)}\n\n")
    for k, v in notes.items():
        r.write(f"## {k} ({len(v)})\n")
        for x in v: r.write(f"- {x}\n")
        r.write("\n")
print("tables", len(tables), "fks", len(fk_blocks))
