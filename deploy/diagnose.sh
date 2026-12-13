#!/usr/bin/env bash
# Read-only diagnostics of the deployed site on the server
D=azizbazar.com
W=~/azizbazar.com
echo "--- docroot listing"; ls -la "$W" | sed -E 's#/home/[A-Za-z0-9_]+#~#g' | head -30
echo "--- .htaccess head"; head -12 "$W/.htaccess"
echo "--- user.ini / php.ini"; cat "$W/.user.ini" 2>/dev/null | head -5; head -5 "$W/php.ini" 2>/dev/null
echo "--- curl health (headers+body head)"; curl -sk -i --resolve $D:443:127.0.0.1 https://$D/api/health | head -15
echo "--- curl index.php direct"; curl -sk -o /dev/null -w '%{http_code} %{content_type}\n' --resolve $D:443:127.0.0.1 https://$D/index.php
echo "--- apache error log tail (this user)"; tail -5 ~/logs/*error* 2>/dev/null | sed -E 's#/home/[A-Za-z0-9_]+#~#g' | cut -c1-300
echo "--- app error_log"; tail -5 "$W/error_log" 2>/dev/null | cut -c1-300
echo "--- laravel log"; tail -c 800 ~/azizbazar-app/shared/storage/logs/laravel.log 2>/dev/null
echo "--- php handler for domain"; uapi LangPHP php_get_vhost_versions --output=json 2>/dev/null | head -c 600
