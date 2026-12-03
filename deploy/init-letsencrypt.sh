#!/usr/bin/env bash
# Primera emisión de certificados Let's Encrypt (solo se corre UNA vez en la EC2).
#
# El problema del huevo y la gallina: Nginx no arranca sin certificados, y Let's Encrypt
# necesita un Nginx en el puerto 80 para validar el dominio. Se resuelve así:
#   1) crear un certificado temporal falso  2) arrancar Nginx  3) pedir el real  4) recargar.
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -f .env ]; then echo "Falta deploy/.env (copia .env.example)"; exit 1; fi
set -a; source .env; set +a

DOMAINS=("${FRONTEND_DOMAIN:-aym-fe.jorgeup.fun}" "${BACKEND_DOMAIN:-aym-be.jorgeup.fun}")
EMAIL="${LETSENCRYPT_EMAIL:?Define LETSENCRYPT_EMAIL en .env}"
STAGING="${STAGING:-0}"   # STAGING=1 para pruebas sin gastar el límite de Let's Encrypt

echo "### Construyendo imágenes..."
docker compose build

for d in "${DOMAINS[@]}"; do
  echo "### Certificado temporal para $d"
  docker compose run --rm --entrypoint "sh -c \"\
    mkdir -p /etc/letsencrypt/live/$d && \
    openssl req -x509 -nodes -newkey rsa:2048 -days 1 \
      -keyout /etc/letsencrypt/live/$d/privkey.pem \
      -out /etc/letsencrypt/live/$d/fullchain.pem -subj '/CN=localhost'\"" certbot
done

echo "### Arrancando Nginx (y sus dependencias)..."
docker compose up -d --force-recreate nginx

for d in "${DOMAINS[@]}"; do
  echo "### Borrando el temporal de $d y pidiendo el certificado real"
  docker compose run --rm --entrypoint "sh -c \"\
    rm -rf /etc/letsencrypt/live/$d /etc/letsencrypt/archive/$d /etc/letsencrypt/renewal/$d.conf\"" certbot

  STAGING_ARG=""
  if [ "$STAGING" != "0" ]; then STAGING_ARG="--staging"; fi
  docker compose run --rm --entrypoint "certbot certonly --webroot -w /var/www/certbot \
    $STAGING_ARG --email $EMAIL -d $d --rsa-key-size 4096 --agree-tos --no-eff-email --force-renewal" certbot
done

echo "### Recargando Nginx con los certificados reales..."
docker compose exec nginx nginx -s reload
docker compose up -d
echo "Listo. Revisa https://${DOMAINS[0]} y https://${DOMAINS[1]}/health"
