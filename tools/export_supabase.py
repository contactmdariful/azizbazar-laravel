#!/usr/bin/env python3
"""Read-only export of the live Supabase project into NDJSON files + storage files.

Output (never committed, never uploaded as a workflow artifact):
  OUT/db/<table>.ndjson   one JSON object per line (public tables, and auth_users from auth.users)
  OUT/db/_counts.json     row counts and a few aggregates for verification
  OUT/files/<bucket>/<object name>
Only SELECT statements run, inside a READ ONLY transaction.
"""
import json, os, sys, urllib.request, urllib.parse, urllib.error
from concurrent.futures import ThreadPoolExecutor
import psycopg2

out = sys.argv[1]
os.makedirs(f"{out}/db", exist_ok=True)
os.makedirs(f"{out}/files", exist_ok=True)

conn = psycopg2.connect(os.environ["SUPABASE_DB_URL"], options="-c TimeZone=UTC")
conn.set_session(readonly=True, autocommit=False)
cur = conn.cursor(name=None)

cur.execute("select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1")
tables = [r[0] for r in cur.fetchall()]
counts = {}


def dump(name, sql):
    n = 0
    with open(f"{out}/db/{name}.ndjson", "w", encoding="utf-8") as f:
        c = conn.cursor(name=f"c_{name}")
        c.itersize = 2000
        c.execute(sql)
        for (js,) in c:
            f.write(js if isinstance(js, str) else json.dumps(js))
            f.write("\n")
            n += 1
        c.close()
    counts[name] = n


for t in tables:
    dump(t, f'select row_to_json(t)::text from public."{t}" t')
dump("auth_users", "select to_jsonb(u)::text from auth.users u")

# aggregates the importer re-computes on MariaDB
agg = {}
for key, sql in {
    "orders_total_sum": "select coalesce(sum(total),0)::text from public.orders",
    "order_items_qty_sum": "select coalesce(sum(quantity),0)::text from public.order_items",
    "variants_stock_sum": "select coalesce(sum(stock),0)::text from public.product_variants",
}.items():
    try:
        cur.execute(sql); agg[key] = cur.fetchone()[0]
    except Exception as e:
        conn.rollback(); agg[key] = None
json.dump({"counts": counts, "aggregates": agg}, open(f"{out}/db/_counts.json", "w"))

# ---- storage files
cur.execute("select bucket_id, name from storage.objects where name not like '%/.emptyFolderPlaceholder' order by 1,2")
objs = cur.fetchall()
conn.rollback(); conn.close()

ref = os.environ.get("SUPABASE_REF", "anrlqqvuxfsktjwgzisj")
svc = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
failed = []


def fetch(item):
    bucket, name = item
    q = urllib.parse.quote(name)
    dest = os.path.join(out, "files", bucket, name)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    urls = [(f"https://{ref}.supabase.co/storage/v1/object/public/{bucket}/{q}", {})]
    if svc:
        urls.append((f"https://{ref}.supabase.co/storage/v1/object/{bucket}/{q}", {"Authorization": f"Bearer {svc}", "apikey": svc}))
    for u, h in urls:
        for _ in range(3):
            try:
                with urllib.request.urlopen(urllib.request.Request(u, headers=h), timeout=60) as r, open(dest, "wb") as f:
                    while True:
                        b = r.read(1 << 16)
                        if not b: break
                        f.write(b)
                return None
            except urllib.error.HTTPError as e:
                if e.code in (400, 401, 403, 404): break
            except Exception:
                pass
    return item


with ThreadPoolExecutor(8) as ex:
    for res in ex.map(fetch, objs):
        if res: failed.append(res)

by_bucket = {}
for b, n in objs: by_bucket[b] = by_bucket.get(b, 0) + 1
fail_by_bucket = {}
for b, n in failed: fail_by_bucket[b] = fail_by_bucket.get(b, 0) + 1
json.dump({"objects": by_bucket, "failed": fail_by_bucket, "failed_names": [f"{b}/{n}" for b, n in failed]}, open(f"{out}/db/_files.json", "w"))
print("tables", len(tables), "rows", sum(counts.values()), "objects", len(objs), "failed", len(failed))
