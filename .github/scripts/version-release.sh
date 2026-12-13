#!/usr/bin/env bash
set -euo pipefail

bunx --no-install changeset version

author_version=$(jq -er .version packages/author/package.json)
cli_version=$(jq -er .version apps/cli/package.json)
starter=catalogs/author/templates/catalog/package.json

# Stack Effect tokens make this template invalid JSON before rendering.
sed -i -E \
  -e "s/(\"@stack-effect\/author\": \"~)[^\"]+(\")/\1${author_version}\2/" \
  -e "s/(\"stack-effect\": \"~)[^\"]+(\")/\1${cli_version}\2/" \
  "$starter"
grep -Fq "\"@stack-effect/author\": \"~${author_version}\"" "$starter"
grep -Fq "\"stack-effect\": \"~${cli_version}\"" "$starter"

bun run docs:generate
