#!/usr/bin/env python3
"""Build backend/database/schema_meta.json (column kinds, primary keys, unique sets, foreign keys)
by parsing the generated Laravel migrations. Schema only."""
import re, json, glob, os, sys
mig = sorted(glob.glob(sys.argv[1] + "/*.php"))
KIND = {"uuid": "uuid", "string": "text", "text": "text", "longText": "text", "integer": "int", "smallInteger": "int", "bigInteger": "int",
        "increments": "int", "smallIncrements": "int", "bigIncrements": "int", "decimal": "float", "double": "float", "float": "float",
        "boolean": "bool", "dateTime": "datetime", "timestamp": "datetime", "date": "date", "time": "time", "json": "json",
        "enum": "text", "binary": "binary", "rememberToken": "text"}
meta = {}
def tbl(t): return meta.setdefault(t, {"columns": {}, "pk": [], "unique": [], "fks": [], "nullable": []})
for f in mig:
    s = open(f).read()
    for m in re.finditer(r"Schema::create\('(\w+)', function \(Blueprint \$table\) \{(.*?)\n        \}\);", s, re.S):
        t, body = m.group(1), m.group(2)
        T = tbl(t)
        for line in body.split("\n"):
            line = line.strip()
            mm = re.match(r"\$table->(\w+)\('(\w+)'", line)
            if mm and mm.group(1) in KIND:
                typ, col = mm.groups()
                T["columns"][col] = KIND[typ]
                if "->nullable()" in line: T["nullable"].append(col)
                if "->primary()" in line or typ.endswith("ncrements"): T["pk"] = [col]
                continue
            if line.startswith("$table->timestamps"):
                T["columns"]["created_at"] = "datetime"; T["columns"]["updated_at"] = "datetime"
            mp = re.match(r"\$table->primary\(\[(.*?)\]\)", line)
            if mp: T["pk"] = re.findall(r"'(\w+)'", mp.group(1))
            mu = re.match(r"\$table->unique\(\[(.*?)\]\)", line)
            if mu: T["unique"].append(re.findall(r"'(\w+)'", mu.group(1)))
        if t == "users":
            T["columns"].update({"deleted_at": "datetime"})
    for m in re.finditer(r"Schema::table\('(\w+)', function \(Blueprint \$table\) \{(.*?)\n        \}\);", s, re.S):
        t, body = m.group(1), m.group(2)
        for fm in re.finditer(r"foreign\(\[(.*?)\]\)->references\(\[(.*?)\]\)->on\('(\w+)'\)->onDelete\('([\w ]+)'\)", body):
            tbl(t)["fks"].append({"cols": re.findall(r"'(\w+)'", fm.group(1)), "ref": fm.group(3),
                                   "refcols": re.findall(r"'(\w+)'", fm.group(2)), "onDelete": fm.group(4)})
for t, T in meta.items():
    T["nullable"] = sorted(set(T["nullable"]))
out = sys.argv[2]
json.dump(meta, open(out, "w"), indent=1, sort_keys=True)
print(len(meta), "tables;", sum(len(T["fks"]) for T in meta.values()), "fks ->", out)
