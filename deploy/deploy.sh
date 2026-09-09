#!/bin/sh
set -eu

APP_DIR="${APP_DIR:-/opt/hokm}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3001/health}"
: "${HOKM_IMAGE:?HOKM_IMAGE must be set to an immutable container tag}"

cd "$APP_DIR"
previous_image="$(docker inspect --format '{{.Config.Image}}' hokm 2>/dev/null || true)"
export HOKM_IMAGE

compose_file="$APP_DIR/compose.yaml"
caddy_file="$APP_DIR/Caddyfile"
deploy_file="$APP_DIR/deploy.sh"
configuration_activated=0
had_previous_compose=0
had_previous_caddy=0
had_previous_deploy=0

restore_configuration() {
  [ "$configuration_activated" -eq 1 ] || return 0

  if [ "$had_previous_compose" -eq 1 ]; then
    mv -f "$compose_file.previous" "$compose_file" || return 1
  else
    rm -f "$compose_file" || return 1
  fi
  if [ "$had_previous_caddy" -eq 1 ]; then
    mv -f "$caddy_file.previous" "$caddy_file" || return 1
  else
    rm -f "$caddy_file" || return 1
  fi
  if [ "$had_previous_deploy" -eq 1 ]; then
    mv -f "$deploy_file.previous" "$deploy_file" || return 1
  else
    rm -f "$deploy_file" || return 1
  fi

  configuration_activated=0
}

validate_configuration() {
  candidate_compose="$1"
  candidate_caddy="$2"

  docker compose -f "$candidate_compose" config --quiet &&
    docker compose -f "$candidate_compose" pull &&
    docker run --rm --volume "$candidate_caddy:/etc/caddy/Caddyfile:ro" \
      caddy:2.10.2-alpine caddy validate \
      --config /etc/caddy/Caddyfile --adapter caddyfile
}

activate_staged_configuration() {
  if [ ! -e "$compose_file.next" ] && [ ! -e "$caddy_file.next" ] && [ ! -e "$deploy_file.next" ]; then
    validate_configuration "$compose_file" "$caddy_file"
    return
  fi

  if [ ! -f "$compose_file.next" ] || [ ! -f "$caddy_file.next" ] || [ ! -f "$deploy_file.next" ]; then
    printf '%s\n' 'The staged deployment bundle is incomplete.' >&2
    return 1
  fi

  validate_configuration "$compose_file.next" "$caddy_file.next" || return 1

  if [ -f "$compose_file" ]; then
    cp -p "$compose_file" "$compose_file.previous" || return 1
    had_previous_compose=1
  fi
  if [ -f "$caddy_file" ]; then
    cp -p "$caddy_file" "$caddy_file.previous" || return 1
    had_previous_caddy=1
  fi
  if [ -f "$deploy_file" ]; then
    cp -p "$deploy_file" "$deploy_file.previous" || return 1
    had_previous_deploy=1
  fi

  configuration_activated=1
  if ! mv -f "$compose_file.next" "$compose_file" ||
    ! mv -f "$caddy_file.next" "$caddy_file" ||
    ! mv -f "$deploy_file.next" "$deploy_file"; then
    printf '%s\n' 'Could not activate the complete deployment bundle.' >&2
    restore_configuration || printf '%s\n' 'Could not restore the previous deployment bundle.' >&2
    return 1
  fi
}

discard_configuration_backup() {
  rm -f "$compose_file.previous" "$caddy_file.previous" "$deploy_file.previous"
  configuration_activated=0
}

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
    if ! timeout 120 docker compose down --remove-orphans; then
      printf '%s\n' 'The failed first-deployment stack could not be stopped.' >&2
      return 1
    fi
    if ! restore_configuration; then
      printf '%s\n' 'The previous deployment files could not be restored after cleanup.' >&2
      return 1
    fi
    printf '%s\n' 'The first deployment failed; there is no previous image to restore.' >&2
    return 1
  fi

  if ! restore_configuration; then
    printf '%s\n' 'Rollback failed while restoring the previous deployment bundle.' >&2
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
  if ! wait_for_public_health; then
    printf '%s\n' 'Rollback did not restore the public health endpoint.' >&2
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

if ! activate_staged_configuration; then
  printf '%s\n' 'Deployment bundle validation or activation failed.' >&2
  exit 1
fi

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

discard_configuration_backup
printf 'Deployed %s\n' "$HOKM_IMAGE"
