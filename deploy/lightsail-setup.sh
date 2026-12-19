#!/usr/bin/env bash
# One-time server setup for an AWS Lightsail Ubuntu 22.04/24.04 instance.
# Installs Node.js 20, MySQL 8, Nginx, PM2 and Certbot.
#   chmod +x deploy/lightsail-setup.sh && sudo ./deploy/lightsail-setup.sh
set -euo pipefail

echo "==> Updating packages"
apt-get update -y && apt-get upgrade -y

echo "==> Installing Node.js 20"
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt-get install -y nodejs build-essential

echo "==> Installing MySQL 8, Nginx, Certbot"
apt-get install -y mysql-server nginx certbot python3-certbot-nginx

echo "==> Securing MySQL to localhost only"
sed -i 's/^bind-address.*/bind-address = 127.0.0.1/' /etc/mysql/mysql.conf.d/mysqld.cnf || true
grep -q '^default-time-zone' /etc/mysql/mysql.conf.d/mysqld.cnf || echo "default-time-zone = '+05:30'" >> /etc/mysql/mysql.conf.d/mysqld.cnf
systemctl enable --now mysql
systemctl restart mysql

echo "==> Installing PM2"
npm install -g pm2
pm2 startup systemd -u "${SUDO_USER:-ubuntu}" --hp "/home/${SUDO_USER:-ubuntu}" || true

echo "==> Firewall (Lightsail networking tab must also allow 80/443)"
ufw allow OpenSSH || true
ufw allow 'Nginx Full' || true

echo "==> Daily MySQL backup at 02:30 (keeps 14 days) in /var/backups/bourani"
mkdir -p /var/backups/bourani
cat > /etc/cron.d/bourani-backup <<'CRON'
30 2 * * * root mysqldump --single-transaction --routines bourani | gzip > /var/backups/bourani/bourani-$(date +\%F).sql.gz && find /var/backups/bourani -name '*.sql.gz' -mtime +14 -delete
CRON

echo
echo "Done. Next steps:"
echo "  1. Edit the password in deploy/mysql-setup.sql, then: sudo mysql < deploy/mysql-setup.sql"
echo "  2. cp backend/.env.example backend/.env  and fill DB_*, JWT_SECRET, CORS_ORIGIN, PUBLIC_API_URL"
echo "  3. ./deploy/deploy.sh"
