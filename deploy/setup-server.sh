#!/usr/bin/env bash
# One-time setup for a fresh Ubuntu server (AWS EC2 t3.small, 2 GB RAM).
#   sudo ./deploy/setup-server.sh
# Installs Docker, adds 2 GB of swap, opens only ports 22, 80 and 443, keeps system logs
# for 30 days, and creates the host folders the containers write to. Safe to run again.
set -euo pipefail

if [[ $EUID -ne 0 ]]; then
  echo "Run as root: sudo $0" >&2
  exit 1
fi

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
# Must match APP_UID in Dockerfile.api and Dockerfile.web: the container user that owns the data folders
APP_UID=10001
SWAP_FILE=/swapfile
SWAP_SIZE=2G
# The login user you ran sudo from; gets permission to run docker and owns the settings files
DEPLOY_USER="${SUDO_USER:-}"

step() { printf '\n==> %s\n' "$*"; }

step "Packages"
apt-get update -y
apt-get install -y ca-certificates curl git sqlite3 ufw

step "Docker and the Compose plugin (from Docker's own apt repository)"
if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  # shellcheck disable=SC1091
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${UBUNTU_CODENAME:-$VERSION_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker
if [[ -n "$DEPLOY_USER" ]]; then
  usermod -aG docker "$DEPLOY_USER"
fi

step "Swap: ${SWAP_SIZE} (the 2 GB of RAM is not enough to build the website)"
if ! grep -q "^${SWAP_FILE} " /proc/swaps; then
  if [[ ! -f "$SWAP_FILE" ]]; then
    fallocate -l "$SWAP_SIZE" "$SWAP_FILE"
    chmod 600 "$SWAP_FILE"
    mkswap "$SWAP_FILE"
  fi
  swapon "$SWAP_FILE"
fi
if ! grep -q "^${SWAP_FILE} " /etc/fstab; then
  echo "${SWAP_FILE} none swap sw 0 0" >> /etc/fstab
fi
# Use swap only when RAM is nearly full
echo "vm.swappiness=10" > /etc/sysctl.d/99-kyb-swap.conf
sysctl -q -p /etc/sysctl.d/99-kyb-swap.conf

step "Firewall: only SSH (22), HTTP (80) and HTTPS (443)"
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw default deny incoming
ufw default allow outgoing
ufw --force enable
ufw status verbose

step "System logs kept 30 days (journald), capped at 1 GB"
mkdir -p /etc/systemd/journald.conf.d
cat > /etc/systemd/journald.conf.d/kyb.conf <<'EOF'
[Journal]
Storage=persistent
MaxRetentionSec=30day
SystemMaxUse=1G
EOF
systemctl restart systemd-journald

step "Data folders (owned by the container user, UID ${APP_UID})"
cd "$REPO_DIR"
mkdir -p .data .cache backups data/sanctions
chown -R "$APP_UID:$APP_UID" .data .cache data/sanctions
chmod 700 .data backups

step "Settings files (.env.api for the API, .env.web for the website)"
for name in api web; do
  if [[ ! -f ".env.${name}" ]]; then
    cp ".env.${name}.example" ".env.${name}"
    chmod 600 ".env.${name}"
    if [[ -n "$DEPLOY_USER" ]]; then
      chown "$DEPLOY_USER:$DEPLOY_USER" ".env.${name}"
    fi
    echo "Created .env.${name} from the example. Fill it in before the first start."
  else
    echo ".env.${name} already exists; left as it is."
  fi
done

step "Done"
cat <<EOF
Next steps (see DEPLOY.md):
  1. Log out and back in, so the docker group applies to $DEPLOY_USER.
  2. Edit $REPO_DIR/.env.api (Companies House key) and $REPO_DIR/.env.web (domain, site URL).
  3. ./deploy/update-sanctions.sh   (downloads the UK Sanctions List)
  4. docker compose --env-file .env.web up -d --build
EOF
