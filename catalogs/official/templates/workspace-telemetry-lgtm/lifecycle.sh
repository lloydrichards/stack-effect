#!/usr/bin/env bash
set -euo pipefail

fail() { printf '%s\n' "$*" >&2; exit 1; }

action=${1:-}
case $action in up|status|down) ;; *) fail 'Usage: lifecycle.sh up|status|down' ;; esac
root=$(cd "$(dirname "$0")/../.." && pwd -P)
if command -v sha256sum >/dev/null; then
  digest=$(printf '%s' "$root" | sha256sum)
else
  digest=$(printf '%s' "$root" | shasum -a 256)
fi
slug=$(basename "$root" | LC_ALL=C tr -cs 'a-zA-Z0-9' '-' | cut -c1-35)
name="stack-effect-${slug%-}-${digest:0:16}-lgtm"
volume="$name-data"
image=docker.io/grafana/otel-lgtm:0.41.2

# Prefer the engine that already owns this checkout when both are installed.
runtime=${TELEMETRY_CONTAINER_RUNTIME:-}
case $runtime in
  docker|podman) "$runtime" info >/dev/null 2>&1 || fail "Cannot connect to $runtime." ;;
  "")
    fallback=""
    for engine in docker podman; do
      if "$engine" info >/dev/null 2>&1; then
        fallback=${fallback:-$engine}
        if "$engine" container inspect "$name" >/dev/null 2>&1; then
          runtime=$engine
          break
        fi
      fi
    done
    runtime=${runtime:-$fallback}
    [[ -n $runtime ]] || fail 'Start Docker or install rootless Podman, then retry.'
    ;;
  *) fail 'TELEMETRY_CONTAINER_RUNTIME accepts docker or podman.' ;;
esac

state() { "$runtime" container inspect --format '{{.State.Status}}' "$name"; }

addresses() {
  grafana="http://$("$runtime" port "$name" 3000/tcp)"
  endpoint="http://$("$runtime" port "$name" 4318/tcp)"
}
ready() {
  "$runtime" exec "$name" /otel-lgtm/docker/healthcheck.sh >/dev/null 2>&1 &&
    curl --noproxy '*' -fsS --max-time 2 "$grafana/api/health" >/dev/null 2>&1 &&
    curl --noproxy '*' -fsS --max-time 2 -H 'Content-Type: application/x-protobuf' \
      --data-binary '' "$endpoint/v1/traces" >/dev/null 2>&1
}
show_addresses() { printf 'Grafana: %s\nOTEL_EXPORTER_OTLP_ENDPOINT=%s\n' "$grafana" "$endpoint"; }
status=$(state 2>/dev/null || true)

case $action in
  down)
    if [[ $status == running ]]; then "$runtime" stop "$name" >/dev/null; fi
    printf 'Stopped: %s (volume retained: %s)\n' "$name" "$volume"
    exit 0 ;;
  status)
    printf 'Container: %s (%s)\nVolume: %s\n' "$name" "${status:-absent}" "$volume"
    [[ $status == running ]] || exit 0
    addresses
    show_addresses
    ready || fail 'Grafana or its collector is not ready.'
    echo 'Grafana and its collector are ready.'
    exit 0 ;;
esac

grafana_port=${TELEMETRY_GRAFANA_PORT:-3300}
otlp_port=${TELEMETRY_OTLP_PORT:-4318}
for port in "$grafana_port" "$otlp_port"; do
  [[ $port =~ ^[1-9][0-9]{0,4}$ ]] && (( port <= 65535 )) || fail "Invalid TCP port: $port"
done
[[ $grafana_port != "$otlp_port" ]] || fail 'Grafana and OTLP need different host ports.'

if [[ -z $status ]]; then
  if [[ -z ${GF_SECURITY_ADMIN_PASSWORD:-} ]]; then
    [[ -t 0 ]] || fail 'Supply GF_SECURITY_ADMIN_PASSWORD to create the local Grafana container.'
    read -rsp 'Set the local Grafana admin password: ' GF_SECURITY_ADMIN_PASSWORD
    printf '\n' >&2
  fi
  [[ -n $GF_SECURITY_ADMIN_PASSWORD ]] || fail 'Grafana requires an admin password.'
  export GF_SECURITY_ADMIN_PASSWORD
  id=$("$runtime" create --name "$name" \
    --publish "127.0.0.1:$grafana_port:3000" --publish "127.0.0.1:$otlp_port:4318" \
    --env GF_AUTH_ANONYMOUS_ENABLED=false --env GF_SECURITY_ADMIN_PASSWORD \
    --volume "$volume:/data" "$image")
  unset GF_SECURITY_ADMIN_PASSWORD
  # Only this invocation's new container may be removed on failed provisioning.
  trap '"$runtime" rm "$id" >/dev/null 2>&1 || true' EXIT
  "$runtime" cp "$root/observability/lgtm/hello.json" "$id:/otel-lgtm/stack-effect-hello.json"
  "$runtime" cp "$root/observability/lgtm/dashboards.yaml" "$id:/otel-lgtm/grafana/conf/provisioning/dashboards/stack-effect.yaml"
fi

if [[ $status != running ]]; then
  "$runtime" start "$name" >/dev/null || fail "Could not start $name. If a port is occupied, set TELEMETRY_GRAFANA_PORT and TELEMETRY_OTLP_PORT to unused ports (requested $grafana_port and $otlp_port)."
fi
trap - EXIT
addresses
for ((attempt = 0; attempt < 120; attempt++)); do
  if ready; then
    show_addresses
    exit 0
  fi
  [[ $(state) == running ]] || break
  sleep 2
done
fail "LGTM did not become ready. Inspect: $runtime logs $name"
