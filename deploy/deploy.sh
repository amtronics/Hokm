#!/bin/sh
set -eu

APP_DIR="${APP_DIR:-/opt/hokm}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3001/health}"
: "${HOKM_IMAGE:?HOKM_IMAGE must be set to an immutable container tag}"

cd "$APP_DIR"
previous_image="$(docker inspect --format '{{.Config.Image}}' hokm 2>/dev/null || true)"
export HOKM_IMAGE

wait_for_health() {
  attempts=0
  while [ "$attempts" -lt 30 ]; do
    if curl --fail --silent --show-error --connect-timeout 3 --max-time 5 \
      'http://127.0.0.1:3001/health' >/dev/null; then
      return 0
    fi
    attempts=$((attempts + 1))
    sleep 2
  done
  return 1
}

wait_for_public_health() {
  public_attempts=0
  while [ "$public_attempts" -lt 30 ]; do
    if curl --fail --silent --show-error --connect-timeout 3 --max-time 5 \
      "$HEALTH_URL" >/dev/null; then
      return 0
    fi
    public_attempts=$((public_attempts + 1))
    sleep 2
  done
  return 1
}

rollback() {
  if [ -z "$previous_image" ]; then
    printf '%s\n' 'The first deployment failed; there is no previous image to restore.' >&2
    return 1
  fi

  printf 'Rolling back to %s\n' "$previous_image" >&2
  if ! HOKM_IMAGE="$previous_image" timeout 120 \
    docker compose up -d --remove-orphans --force-recreate; then
    printf 'Rollback failed while restoring %s.\n' "$previous_image" >&2
    return 1
  fi
  if ! wait_for_health; then
    printf '%s\n' 'Rollback container did not become healthy.' >&2
    return 1
  fi
}

fail_and_rollback() {
  printf '%s\n' "$1" >&2
  if ! rollback; then
    printf '%s\n' 'Automatic rollback was incomplete; production needs manual attention.' >&2
  fi
  exit 1
}

docker compose config --quiet
docker compose pull
docker compose run --rm --no-deps caddy \
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile

# Recreate both services so an updated bind-mounted Caddyfile is loaded.
if ! timeout 120 docker compose up -d --remove-orphans --force-recreate; then
  fail_and_rollback "Compose failed while deploying $HOKM_IMAGE."
fi

if ! wait_for_health; then
  fail_and_rollback "Deployment health check failed for $HOKM_IMAGE."
fi

if ! wait_for_public_health; then
  fail_and_rollback "Public health check failed for $HEALTH_URL."
fi

printf 'Deployed %s\n' "$HOKM_IMAGE"
