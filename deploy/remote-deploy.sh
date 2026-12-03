#!/usr/bin/env bash
# Se ejecuta EN LA EC2 en cada despliegue (lo llama .github/workflows/deploy.yml por SSH).
# Es idempotente: la primera vez instala todo; las siguientes solo actualiza los contenedores.
#
#   Entrada estándar: token para descargar las imágenes de ghcr.io (no se pasa por argumentos)
#   Variable GHCR_USER: usuario de GitHub dueño de las imágenes
set -euo pipefail
cd "$(dirname "$0")"

# ---- 1. Docker (solo la primera vez) ----
if ! command -v docker >/dev/null 2>&1; then
  echo "### Instalando Docker..."
  . /etc/os-release
  if [ "${ID:-}" = "amzn" ]; then
    sudo dnf install -y docker
    sudo mkdir -p /usr/local/lib/docker/cli-plugins
    sudo curl -fsSL "https://github.com/docker/compose/releases/latest/download/docker-compose-linux-$(uname -m)" \
      -o /usr/local/lib/docker/cli-plugins/docker-compose
    sudo chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
    sudo systemctl enable --now docker
  else
    # Instalador oficial; si aún no soporta esta versión de Ubuntu, paquetes de Ubuntu
    if ! curl -fsSL https://get.docker.com | sudo sh; then
      echo "### El instalador oficial falló; usando los paquetes de Ubuntu"
      sudo apt-get update
      sudo DEBIAN_FRONTEND=noninteractive apt-get install -y docker.io docker-compose-v2
      sudo systemctl enable --now docker
    fi
  fi
  docker compose version >/dev/null 2>&1 || sudo docker compose version
  sudo usermod -aG docker "$USER"
fi
DOCKER="docker"
if ! docker info >/dev/null 2>&1; then DOCKER="sudo docker"; fi
export DOCKER

# ---- 2. Memoria de intercambio (una t3.micro solo tiene 1 GB de RAM) ----
if ! swapon --show | grep -q .; then
  echo "### Creando 2 GB de swap..."
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile >/dev/null
  sudo swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

# Ante cualquier error, mostrar el estado y los logs para poder diagnosticar desde Actions
diagnostico() {
  echo "================ DIAGNÓSTICO ================"
  $DOCKER compose ps -a || true
  echo "---- backend ----";  $DOCKER compose logs --tail=40 backend || true
  echo "---- nginx ----";    $DOCKER compose logs --tail=20 nginx || true
}
trap 'diagnostico' ERR

# ---- 3. Descargar las imágenes nuevas ----
read -r GHCR_TOKEN || true
if [ -n "${GHCR_TOKEN:-}" ]; then
  echo "$GHCR_TOKEN" | $DOCKER login ghcr.io -u "${GHCR_USER:?}" --password-stdin >/dev/null
fi
$DOCKER compose pull

# ---- 4. Certificados (solo si aún no existen) ----
set -a; source .env; set +a
tiene_cert() {
  $DOCKER compose run --rm --no-deps --entrypoint \
    "test -s /etc/letsencrypt/live/$1/fullchain.pem -a -s /etc/letsencrypt/renewal/$1.conf" certbot >/dev/null 2>&1
}
if ! tiene_cert "$FRONTEND_DOMAIN" || ! tiene_cert "$BACKEND_DOMAIN"; then
  echo "### No hay certificados todavía: pidiéndolos a Let's Encrypt"
  chmod +x init-letsencrypt.sh
  ./init-letsencrypt.sh
fi

# ---- 5. Levantar / actualizar ----
$DOCKER compose up -d --remove-orphans
$DOCKER image prune -f >/dev/null

echo "### Esperando al backend..."
for _ in $(seq 1 30); do
  if $DOCKER compose exec -T backend wget -qO- http://localhost:8001/health >/dev/null 2>&1; then
    echo "Backend en línea."
    $DOCKER compose ps
    exit 0
  fi
  sleep 3
done
echo "ERROR: el backend no respondió."
diagnostico
exit 1
