#!/usr/bin/env bash
D=azizbazar.com
for p in / /index.html /robots.txt /assets/ /index.php /api/health /storage/ /nonexistent-xyz; do
  printf '%s -> ' "$p"; curl -sk -o /dev/null -w '%{http_code} %{content_type} size=%{size_download}\n' --resolve $D:443:127.0.0.1 https://$D$p
done
echo "--- http (80)"; curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' --resolve $D:80:127.0.0.1 http://$D/robots.txt
echo "--- robots body"; curl -sk --resolve $D:443:127.0.0.1 https://$D/robots.txt | head -3
echo "--- subdomain vhosts using this docroot?"; uapi DomainInfo domains_data --output=json 2>/dev/null | grep -o '"documentroot":"[^"]*azizbazar[^"]*"' | sed -E 's#/home/[A-Za-z0-9_]+#~#g'
echo "--- php cli run of entry"; /opt/cpanel/ea-php83/root/usr/bin/php -r '$_SERVER["REQUEST_URI"]="/api/health";$_SERVER["REQUEST_METHOD"]="GET";$_SERVER["HTTP_HOST"]="azizbazar.com";chdir(getenv("HOME")."/azizbazar.com");require "index.php";' 2>&1 | head -12
