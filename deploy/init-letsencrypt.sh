#!/usr/bin/env bash
# Primera emisión de certificados Let's Encrypt. remote-deploy.sh lo llama solo si aún no hay certificados.
#
# El problema del huevo y la gallina: Nginx no arranca sin certificados, y Let's Encrypt
# necesita un Nginx en el puerto 80 para validar el dominio. Se resuelve así:
#   1) crear un certificado temporal falso  2) arrancar Nginx  3) pedir el real  4) recargar.
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -f .env ]; then echo "Falta deploy/.env"; exit 1; fi
set -a; source .env; set +a

DC="${DOCKER:-docker} compose"
DOMAINS=("${FRONTEND_DOMAIN:-aym-fe.jorgeup.fun}" "${BACKEND_DOMAIN:-aym-be.jorgeup.fun}")
EMAIL="${LETSENCRYPT_EMAIL:?Define LETSENCRYPT_EMAIL}"
STAGING="${STAGING:-0}"   # STAGING=1 para pruebas sin gastar el límite de Let's Encrypt

# Antes de gastar intentos, comprobar que el DNS apunte a esta máquina.
# Con el proxy de Cloudflare (nube naranja) el DNS muestra IPs de Cloudflare: eso es válido.
es_cloudflare() {  # rangos IPv4 de Cloudflare más comunes
  case "$1" in 104.1[6-9].*|104.2[0-7].*|172.6[4-9].*|172.7[01].*|188.114.9[6-9].*|162.158.*|141.101.*|108.162.*|190.93.*|197.234.*|198.41.*|173.245.*|103.21.*|103.22.*|103.31.*) return 0;; esac
  return 1
}
MI_IP="$(curl -fsS https://checkip.amazonaws.com || true)"
for d in "${DOMAINS[@]}"; do
  IP_DNS="$(getent ahostsv4 "$d" | awk 'NR==1{print $1}')"
  if [ -z "$IP_DNS" ]; then
    echo "ERROR: $d no existe en el DNS. Crea en Cloudflare el registro A de $d hacia ${MI_IP:-la IP de la EC2}."
    exit 1
  elif es_cloudflare "$IP_DNS"; then
    echo "Aviso: $d pasa por el proxy de Cloudflare ($IP_DNS); no se puede verificar que apunte a $MI_IP."
  elif [ -n "$MI_IP" ] && [ "$IP_DNS" != "$MI_IP" ]; then
    echo "ERROR: $d apunta a $IP_DNS y esta EC2 es $MI_IP. Corrige el registro A en Cloudflare."
    exit 1
  fi
done

for d in "${DOMAINS[@]}"; do
  echo "### Certificado temporal para $d"
  $DC run --rm --entrypoint "sh -c \"\
    mkdir -p /etc/letsencrypt/live/$d && \
    openssl req -x509 -nodes -newkey rsa:2048 -days 1 \
      -keyout /etc/letsencrypt/live/$d/privkey.pem \
      -out /etc/letsencrypt/live/$d/fullchain.pem -subj '/CN=localhost'\"" certbot
done

echo "### Arrancando Nginx (y sus dependencias)..."
$DC up -d --force-recreate nginx

# Let's Encrypt permite solo 5 validaciones fallidas por hora y subdominio:
# antes de pedir, comprobar que el reto llega a ESTE Nginx (debe responder 404, no 5xx).
for d in "${DOMAINS[@]}"; do
  ok=""
  for _ in $(seq 1 20); do
    code="$(curl -s -o /dev/null -w '%{http_code}' "http://$d/.well-known/acme-challenge/comprobacion" || true)"
    if [ "$code" = "404" ]; then ok=1; break; fi
    sleep 3
  done
  if [ -z "$ok" ]; then
    echo "ERROR: http://$d/.well-known/acme-challenge/ responde $code en vez de 404."
    echo "El dominio no está llegando a este Nginx; no se pide el certificado para no gastar intentos."
    exit 1
  fi
  echo "$d llega a este servidor (404 de prueba): OK"
done

for d in "${DOMAINS[@]}"; do
  echo "### Borrando el temporal de $d y pidiendo el certificado real"
  $DC run --rm --entrypoint "sh -c \"\
    rm -rf /etc/letsencrypt/live/$d /etc/letsencrypt/archive/$d /etc/letsencrypt/renewal/$d.conf\"" certbot

  STAGING_ARG=""
  if [ "$STAGING" != "0" ]; then STAGING_ARG="--staging"; fi
  $DC run --rm --entrypoint "certbot certonly --webroot -w /var/www/certbot \
    $STAGING_ARG --email $EMAIL -d $d --rsa-key-size 4096 --agree-tos --no-eff-email --force-renewal" certbot
done

echo "### Recargando Nginx con los certificados reales..."
$DC exec nginx nginx -s reload
echo "Certificados listos."
