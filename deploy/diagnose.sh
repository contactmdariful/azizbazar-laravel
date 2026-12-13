#!/usr/bin/env bash
D=azizbazar.com
IP=$(echo "$SSH_CONNECTION" | awk '{print $3}')
echo "server_ip_known=$([ -n "$IP" ] && echo yes || echo no)"
for p in / /robots.txt /index.php /api/health /sitemap.xml /storage/v1/object/public/product-images/none.png /nonexistent-xyz /admin; do
  printf '%s -> ' "$p"; curl -sk -o /dev/null -w '%{http_code} %{content_type} size=%{size_download}\n' --resolve $D:443:$IP https://$D$p
done
echo "--- health body"; curl -sk --resolve $D:443:$IP https://$D/api/health; echo
echo "--- index title"; curl -sk --resolve $D:443:$IP https://$D/ | grep -o '<title>[^<]*</title>' | head -1
echo "--- tls cert subject"; echo | openssl s_client -connect $IP:443 -servername $D 2>/dev/null | openssl x509 -noout -subject -enddate 2>/dev/null
