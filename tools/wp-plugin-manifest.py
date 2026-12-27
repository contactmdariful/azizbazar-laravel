"""Writes the plugin update manifest from the plugin header and readme.txt changelog (see build-wp-plugin.sh)."""
import html, json, re, sys
src, out = sys.argv[1], sys.argv[2]
head = open(f"{src}/azizbazar-reseller-sync.php", encoding="utf-8").read()
readme = open(f"{src}/readme.txt", encoding="utf-8").read()
def field(name, text):
    m = re.search(rf"^\s*\*?\s*{re.escape(name)}:\s*(.+)$", text, re.M)
    return m.group(1).strip() if m else ""
version = field("Version", head)
log = readme.split("== Changelog ==", 1)[1].strip() if "== Changelog ==" in readme else ""
entries = []
for block in re.split(r"^= ", log, flags=re.M):
    block = block.strip()
    if not block:
        continue
    ver, _, body = block.partition(" =")
    items = [l.lstrip("* ").strip() for l in body.strip().splitlines() if l.strip().startswith("*")]
    entries.append({"version": ver.strip(), "changes": items})
desc = readme.split("== Description ==", 1)[1].split("==", 1)[0].strip() if "== Description ==" in readme else ""
def to_html(es):
    return "".join(f"<h4>{html.escape(e['version'])}</h4><ul>" + "".join(f"<li>{html.escape(c)}</li>" for c in e["changes"]) + "</ul>" for e in es)
manifest = {
    "name": "Aziz Bazar Reseller Sync",
    "slug": "azizbazar-reseller-sync",
    "version": version,
    "download_url": "https://azizbazar.com/downloads/azizbazar-reseller-sync.zip?v=" + version,
    "homepage": "https://azizbazar.com/developers#wordpress",
    "requires": field("Requires at least", head),
    "requires_php": field("Requires PHP", head),
    "tested": field("Tested up to", readme),
    "description": "<p>" + html.escape(desc.splitlines()[0] if desc else "") + "</p>",
    "changelog": entries,
    "changelog_html": to_html(entries),
}
json.dump(manifest, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
