#!/bin/sh
set -eu

test_root="$(mktemp -d)"
trap 'rm -rf "$test_root"' EXIT

fail() {
  printf 'FAIL: %s\n' "$1" >&2
  exit 1
}

make_fakes() {
  case_dir="$1"
  mkdir -p "$case_dir/bin" "$case_dir/app"
  printf '%s\n' 'old-compose' > "$case_dir/app/compose.yaml"
  printf '%s\n' 'old-caddy' > "$case_dir/app/Caddyfile"
  printf '%s\n' 'old-deploy' > "$case_dir/app/deploy.sh"
  printf '%s\n' 'new-compose' > "$case_dir/app/compose.yaml.next"
  printf '%s\n' 'new-caddy' > "$case_dir/app/Caddyfile.next"
  printf '%s\n' 'new-deploy' > "$case_dir/app/deploy.sh.next"

  cat > "$case_dir/bin/docker" <<'EOF'
#!/bin/sh
printf '%s|%s\n' "${HOKM_IMAGE:-unset}" "$*" >> "$FAKE_DOCKER_LOG"

if [ "$1" = inspect ]; then
  [ "${NO_PREVIOUS_IMAGE:-0}" = 1 ] || printf '%s\n' 'old-image'
  exit 0
fi

if [ "$1" = compose ] && [ "$2" = up ]; then
  printf '%s\n' "${HOKM_IMAGE:-unset}" > "$FAKE_CURRENT_IMAGE"
  if [ "${HOKM_IMAGE:-}" = new-image ] && [ "${FAIL_NEW_UP:-0}" = 1 ]; then
    exit 1
  fi
  if [ "${HOKM_IMAGE:-}" = old-image ] && [ "${FAIL_ROLLBACK:-0}" = 1 ]; then
    exit 1
  fi
fi
EOF

  cat > "$case_dir/bin/curl" <<'EOF'
#!/bin/sh
last_argument=''
for argument in "$@"; do
  last_argument="$argument"
done
if [ "$last_argument" = 'http://127.0.0.1:3001/health' ]; then
  current_image="$(cat "$FAKE_CURRENT_IMAGE" 2>/dev/null || printf '%s' 'new-image')"
  if [ "$current_image" = new-image ] && [ "${FAIL_INTERNAL_NEW:-0}" = 1 ]; then
    exit 1
  fi
  if [ "$current_image" = old-image ] && [ "${FAIL_INTERNAL_OLD:-0}" = 1 ]; then
    exit 1
  fi
fi
if [ "$last_argument" = 'https://hokm.amintronics.uk/health' ] && [ "${FAIL_PUBLIC:-0}" = 1 ]; then
  exit 1
fi
exit 0
EOF

  cat > "$case_dir/bin/sleep" <<'EOF'
#!/bin/sh
exit 0
EOF

  chmod +x "$case_dir/bin/docker" "$case_dir/bin/curl" "$case_dir/bin/sleep"
}

run_failure_case() {
  case_name="$1"
  shift
  case_dir="$test_root/$case_name"
  make_fakes "$case_dir"

  set +e
  env PATH="$case_dir/bin:$PATH" \
    APP_DIR="$case_dir/app" \
    FAKE_DOCKER_LOG="$case_dir/docker.log" \
    FAKE_CURRENT_IMAGE="$case_dir/current-image" \
    HOKM_IMAGE='new-image' \
    HEALTH_URL='https://hokm.amintronics.uk/health' \
    "$@" \
    sh "$(dirname "$0")/deploy.sh" > "$case_dir/output.log" 2>&1
  status=$?
  set -e

  [ "$status" -ne 0 ] || fail "$case_name unexpectedly succeeded"
}

run_failure_case compose_failure env FAIL_NEW_UP=1
grep -F 'old-image|compose up -d --remove-orphans --force-recreate' \
  "$test_root/compose_failure/docker.log" >/dev/null || \
  fail 'Compose update failure did not restore the previous image'

run_failure_case public_failure env FAIL_PUBLIC=1
grep -F 'compose.yaml.next' "$test_root/public_failure/docker.log" >/dev/null || \
  fail 'staged Compose configuration was not validated before activation'
grep -F 'old-image|compose up -d --remove-orphans --force-recreate' \
  "$test_root/public_failure/docker.log" >/dev/null || \
  fail 'public health failure did not restore the previous image'
grep -Fx 'old-compose' "$test_root/public_failure/app/compose.yaml" >/dev/null || \
  fail 'public health failure did not restore the previous Compose file'
grep -Fx 'old-caddy' "$test_root/public_failure/app/Caddyfile" >/dev/null || \
  fail 'public health failure did not restore the previous Caddyfile'
grep -Fx 'old-deploy' "$test_root/public_failure/app/deploy.sh" >/dev/null || \
  fail 'public health failure did not restore the previous deploy script'
grep -F 'Rollback did not restore the public health endpoint.' \
  "$test_root/public_failure/output.log" >/dev/null || \
  fail 'failed public health after rollback was not reported'
grep -F 'Automatic rollback was incomplete; production needs manual attention.' \
  "$test_root/public_failure/output.log" >/dev/null || \
  fail 'incomplete public rollback did not request manual attention'

run_failure_case internal_failure env FAIL_INTERNAL_NEW=1
grep -F 'old-image|compose up -d --remove-orphans --force-recreate' \
  "$test_root/internal_failure/docker.log" >/dev/null || \
  fail 'internal health failure did not restore the previous image'

run_failure_case rollback_health_failure env FAIL_NEW_UP=1 FAIL_INTERNAL_OLD=1
grep -F 'Rollback container did not become healthy.' \
  "$test_root/rollback_health_failure/output.log" >/dev/null || \
  fail 'unhealthy rollback container was not reported clearly'

run_failure_case rollback_failure env FAIL_NEW_UP=1 FAIL_ROLLBACK=1
grep -F 'Rollback failed while restoring old-image.' \
  "$test_root/rollback_failure/output.log" >/dev/null || \
  fail 'rollback failure was not reported clearly'

run_failure_case first_deployment_failure env FAIL_NEW_UP=1 NO_PREVIOUS_IMAGE=1
grep -F 'new-image|compose down --remove-orphans' \
  "$test_root/first_deployment_failure/docker.log" >/dev/null || \
  fail 'failed first-deployment containers were not torn down'
grep -Fx 'old-compose' "$test_root/first_deployment_failure/app/compose.yaml" >/dev/null || \
  fail 'first-deployment cleanup did not restore the prior Compose file'
grep -Fx 'old-caddy' "$test_root/first_deployment_failure/app/Caddyfile" >/dev/null || \
  fail 'first-deployment cleanup did not restore the prior Caddyfile'
grep -Fx 'old-deploy' "$test_root/first_deployment_failure/app/deploy.sh" >/dev/null || \
  fail 'first-deployment cleanup did not restore the prior deploy script'
grep -F 'The first deployment failed; there is no previous image to restore.' \
  "$test_root/first_deployment_failure/output.log" >/dev/null || \
  fail 'first-deployment failure did not explain that rollback is unavailable'

printf '%s\n' 'Deployment failure-path tests passed.'
