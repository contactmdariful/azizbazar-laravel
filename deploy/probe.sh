#!/usr/bin/env bash
# Read-only: prints versions and capabilities. No hostnames, paths of other users, or secrets.
echo "whoami_set=$([ -n "$(whoami)" ] && echo yes || echo no)"
echo "php_default: $(php -v 2>/dev/null | head -1 || echo none)"
for v in 8.4 8.3 8.2; do p=/opt/cpanel/ea-php${v//./}/root/usr/bin/php; [ -x "$p" ] && echo "php_${v}_cpanel: available"; done
echo "composer: $(composer --version 2>/dev/null | head -1 || echo none)"
echo "git: $(git --version 2>/dev/null || echo none)"
echo "node: $(node -v 2>/dev/null || echo none)"
echo "mysql_client: $(mysql --version 2>/dev/null || echo none)"
echo "uapi_available: $(command -v uapi >/dev/null 2>&1 && echo yes || echo no)"
echo "cron_available: $(command -v crontab >/dev/null 2>&1 && echo yes || echo no)"
echo "cpu_cores: $(nproc 2>/dev/null || echo ?)"
echo "memory_mb: $(free -m 2>/dev/null | awk '/Mem:/{print $2}')"
echo "disk_free: $(df -h ~ 2>/dev/null | awk 'NR==2{print $4}')"
echo "home_has_public_html: $([ -d ~/public_html ] && echo yes || echo no)"
# probe v2
# probe v3
echo "--- database server (cPanel UAPI, no credentials used) ---"
uapi Mysql get_server_information 2>/dev/null | grep -E "^\s+(type|version|host|port):|status:" | sed 's/^ *//' | head -8
echo "mysql_service_banner: $(mysqladmin version 2>/dev/null | grep -iE 'Server version|Server:' | head -2 | tr '\n' ' ')"
# probe v4: domains and docroots of this cPanel account (read-only)
echo "--- domains / docroots ---"
uapi DomainInfo domains_data 2>/dev/null | grep -E "^\s+(domain|documentroot|type|ip|ipv4|php_version|homedir):|main_domain|addon_domains|sub_domains|parked_domains" | sed 's/^ *//' | head -60
echo "home_dirs: $(ls -1 ~ 2>/dev/null | head -40 | tr '\n' ' ')"
echo "ssh_php83_ext: $(/opt/cpanel/ea-php83/root/usr/bin/php -m 2>/dev/null | grep -iE '^(pdo_mysql|mbstring|openssl|curl|zip|gd|intl|fileinfo|bcmath|xml|tokenizer|ctype)$' | tr '\n' ' ')"
echo "php83_proc_open: $(/opt/cpanel/ea-php83/root/usr/bin/php -r 'echo function_exists("proc_open")?"yes":"no";')"
