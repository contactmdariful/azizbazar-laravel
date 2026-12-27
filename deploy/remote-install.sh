#!/usr/bin/env bash
# Runs on the cPanel server (bash -s). Input: ~/azizbazar-incoming/{app,web,env.new,target.env}
set -euo pipefail
PHP=/opt/cpanel/ea-php83/root/usr/bin/php
IN=~/azizbazar-incoming
. "$IN/target.env"
APP=~/"$APP_DIR"/app
mkdir -p ~/"$APP_DIR"/shared/storage

# ---- document root: configured, else discovered from cPanel for the main domain
DOMAIN=${PUBLIC_URL#https://}; DOMAIN=${DOMAIN%%/*}
if [ -z "${DOCROOT:-}" ]; then
  DOCROOT=$(uapi DomainInfo domains_data --output=json 2>/dev/null | "$PHP" -r '
    $j=json_decode(stream_get_contents(STDIN),true); $d=$j["result"]["data"]??[]; $want=$argv[1]; $home=getenv("HOME");
    $all=array_merge([$d["main_domain"]??[]],$d["addon_domains"]??[],$d["sub_domains"]??[],$d["parked_domains"]??[]);
    foreach($all as $x){ if(($x["domain"]??"")===$want){ echo str_replace($home."/","",$x["documentroot"]); exit; } }' "$DOMAIN" || true)
fi
if [ -z "${DOCROOT:-}" ]; then
  DOCROOT="$APP_DIR/staging-public"
  echo "DOCROOT_NOTE=domain $DOMAIN is not on this cPanel account yet; using $DOCROOT (not reachable by domain)"
fi
WEB=~/"$DOCROOT"
echo "DOCROOT=$DOCROOT"
mkdir -p "$WEB"

# ---- keep the previous release for rollback
rm -rf ~/"$APP_DIR"/app.prev; [ -d "$APP" ] && mv "$APP" ~/"$APP_DIR"/app.prev || true
mv "$IN/app" "$APP"

# ---- env: reuse APP_KEY, never regenerate (would invalidate sessions/signed URLs)
OLDKEY=$(grep -E '^APP_KEY=' ~/"$APP_DIR"/shared/.env 2>/dev/null | head -1 | cut -d= -f2- || true)
cp "$IN/env.new" ~/"$APP_DIR"/shared/.env
if [ -n "$OLDKEY" ]; then sed -i "s#^APP_KEY=.*#APP_KEY=$OLDKEY#" ~/"$APP_DIR"/shared/.env
else KEY="base64:$(head -c 32 /dev/urandom | base64)"; sed -i "s#^APP_KEY=.*#APP_KEY=$KEY#" ~/"$APP_DIR"/shared/.env; echo "APP_KEY=generated"; fi
chmod 600 ~/"$APP_DIR"/shared/.env
ln -sfn ~/"$APP_DIR"/shared/.env "$APP/.env"

# ---- persistent storage (uploads survive deployments)
mkdir -p ~/"$APP_DIR"/shared/storage/{app/public,app/private,framework/cache/data,framework/sessions,framework/views,logs}
rm -rf "$APP/storage"; ln -sfn ~/"$APP_DIR"/shared/storage "$APP/storage"
chmod -R u+rwX ~/"$APP_DIR"/shared/storage

# ---- web root: only ever touch files this deployment created (manifest), never other sites
if [ "$DOCROOT" = "public_html" ] || [ "$DOCROOT" = "public_html/" ]; then
  echo "ABORT: $DOMAIN points at public_html, which holds other sites. Refusing to overwrite it."; exit 3
fi
MANIFEST="$WEB/.azizbazar-manifest"
if [ -f "$MANIFEST" ]; then
  while IFS= read -r f; do [ -n "$f" ] && [ "$f" != "storage" ] && rm -rf "$WEB/$f"; done < "$MANIFEST"
else
  others=$(find "$WEB" -mindepth 1 -maxdepth 1 ! -name cgi-bin ! -name .well-known ! -name default_index.html ! -name index.html ! -name .htaccess ! -name php.ini ! -name .user.ini ! -name error_log -printf '%f ' 2>/dev/null || true)
  if [ -n "$others" ]; then echo "ABORT: $WEB already has files not from this project ($others). Not touching it."; exit 4; fi
  rm -f "$WEB/index.html" "$WEB/default_index.html" "$WEB/.htaccess"
fi
cp -a "$IN/web/." "$WEB/"
# PHP 8.3 for this domain only (cPanel writes the handler block into .htaccess)
VHOST=${DOMAIN}
uapi LangPHP php_set_vhost_versions version=ea-php83 vhost="$VHOST" 2>&1 | grep -E "status:|errors:|message" | head -3 || true
echo "PHP_HANDLER: $(grep -c 'ea-php83' "$WEB/.htaccess" 2>/dev/null || echo 0) ea-php83 lines in .htaccess"
( cd "$IN/web" && find . -mindepth 1 -maxdepth 1 -printf '%f\n' ) > "$MANIFEST"
sed -i "s#__APP_PATH__#$APP#" "$WEB/index.php"
ln -sfn ~/"$APP_DIR"/shared/storage/app/public "$WEB/storage"

# ---- database + caches
cd "$APP"
"$PHP" artisan migrate --force --no-interaction
"$PHP" artisan config:cache
"$PHP" artisan route:cache
"$PHP" artisan event:cache || true
echo "MIGRATIONS: $("$PHP" artisan migrate:status --no-interaction 2>/dev/null | grep -c Ran) ran"

# ---- scheduler cron: ONLY after cut-over (before that the old system still runs courier sync / SMS;
# running both would double-notify customers). Marker file is created by the cut-over workflow.
LINE="* * * * * $PHP $APP/artisan schedule:run >> /dev/null 2>&1 # azizbazar-scheduler"
if [ "${LIVE:-}" = "1" ] && [ ! -f ~/"$APP_DIR"/shared/CUTOVER_DONE ]; then
  date -u +%FT%TZ > ~/"$APP_DIR"/shared/CUTOVER_DONE
  echo "CUTOVER_MARKED (LIVE=1 in deploy/target.env)"
fi
if [ -f ~/"$APP_DIR"/shared/CUTOVER_DONE ]; then
  ( crontab -l 2>/dev/null | grep -v 'azizbazar-scheduler' || true; echo "$LINE" ) | crontab -
  echo "CRON=installed (live)"
else
  ( crontab -l 2>/dev/null | grep -v 'azizbazar-scheduler' || true ) | crontab -
  echo "CRON=not installed (staging: old system still owns courier sync and SMS)"
fi

rm -rf "$IN"
echo "INSTALL_OK"
