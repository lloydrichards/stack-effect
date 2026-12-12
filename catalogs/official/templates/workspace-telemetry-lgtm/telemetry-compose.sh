#!/usr/bin/env bash

compose_file=tools/telemetry/compose.telemetry.yaml
if [[ -f compose.telemetry.yaml ]]; then
  compose_file=compose.telemetry.yaml
fi

exec docker compose --project-directory . -p "${TELEMETRY_PROJECT_NAME:-${PWD##*/}-telemetry}" -f "$compose_file" "$@"
