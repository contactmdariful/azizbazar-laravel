#!/usr/bin/env bash
D=azizbazar.com
IP=$(echo "$SSH_CONNECTION" | awk '{print $3}')
sleep 20
for p in /api/health /storage/v1/object/public/product-images/none.png /api/sitemap.xml; do
  echo "=== $p"; curl -sk -i --resolve $D:443:$IP https://$D$p | head -20 | cut -c1-200; echo; sleep 5
done
echo "--- laravel log"; tail -c 1500 ~/azizbazar-app/shared/storage/logs/laravel.log 2>/dev/null | sed -E 's#/home/[A-Za-z0-9_]+#~#g'
echo "--- php.ini limits"; cat ~/azizbazar.com/.user.ini | grep -v '^;' | head -10
