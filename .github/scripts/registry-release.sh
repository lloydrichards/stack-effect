#!/usr/bin/env bash
set -euo pipefail

: "${VERCEL_TOKEN:?Set the VERCEL_TOKEN secret}"
: "${VERCEL_PROJECT_ID:?Set the VERCEL_PROJECT_ID variable}"
: "${VERCEL_ORG_ID:?Set the VERCEL_ORG_ID variable}"
export VERCEL_PROJECT_ID VERCEL_ORG_ID

vercel() {
  npx --yes vercel@50.25.2 "$@" --token "$VERCEL_TOKEN"
}

production_origin=https://stack-effect.lloydrichards.dev

check_assets() {
  local origin=$1
  shift
  check_asset "$origin" registry/v1/catalog.json registry/v1/catalog-baseline.json "$@" &&
    check_asset "$origin" 'registry/v1/catalog.json?capability=create-only' registry/v1/catalog.json "$@" || return 1
  local asset
  for asset in registry/v1/{labs,author}.json schemas/v1/stack.effect.schema.json; do
    check_asset "$origin" "$asset" "$asset" "$@" || return 1
  done
}

check_asset() {
  local origin=$1 url=$2 asset=$3
  shift 3
  if ! curl -fsS --max-time 30 "$@" "$origin/$url" | cmp "apps/docs/public/$asset" -; then
    echo "Registry asset differs from the release build at $origin/$url" >&2
    return 1
  fi
}

retry() {
  local attempts=$1 delay=$2 description=$3
  shift 3
  local attempt
  for ((attempt = 1; attempt <= attempts; attempt++)); do
    if "$@"; then return 0; fi
    if ((attempt < attempts)); then
      echo "$description failed (attempt $attempt/$attempts). Retrying in ${delay}s." >&2
      sleep "$delay"
    fi
  done
  echo "$description failed after $attempts attempts." >&2
  return 1
}

check_npm_package() {
  local name=$1 version=$2 tarball
  if ! tarball=$(npm view "$name@latest" --json --prefer-online \
    --fetch-retries=0 --fetch-timeout=10000 |
    jq -er --arg version "$version" '
      select(.version == $version) |
      .dist.tarball | strings | select(startswith("https://registry.npmjs.org/"))
    '); then
    echo "npm latest metadata is not ready for $name@$version" >&2
    return 1
  fi
  curl -fsSL --proto-redir =https --max-time 30 --output /dev/null "$tarball"
}

check_production_registry() {
  check_assets "$production_origin" &&
    timeout 60s bun run --cwd apps/docs check:registry "$production_origin"
}

vercel_api() {
  local endpoint=$1
  shift
  curl -fsS --max-time 30 --get \
    --header "Authorization: Bearer $VERCEL_TOKEN" \
    --data-urlencode "teamId=$VERCEL_ORG_ID" \
    "$@" "https://api.vercel.com/$endpoint"
}

check_promotion_order() {
  local live_deployment live_commit
  if ! live_deployment=$(vercel_api "v4/aliases/${production_origin#https://}" \
    --data-urlencode "projectId=$VERCEL_PROJECT_ID" |
    jq -er --arg project "$VERCEL_PROJECT_ID" '
      select(.projectId == $project) |
      .deploymentId | strings | select(test("^dpl_[A-Za-z0-9]+$"))
    '); then
    echo "Could not resolve the production deployment for $production_origin" >&2
    return 1
  fi
  if ! live_commit=$(vercel_api "v13/deployments/$live_deployment" \
    --data-urlencode "withGitRepoInfo=true" |
    jq -er '
      [.meta.stackEffectReleaseSha, .gitSource.sha, .meta.githubCommitSha] |
      map(strings | select(test("^[0-9a-f]{40}$"))) | first
    '); then
    echo "Production deployment $live_deployment has no valid Git commit SHA" >&2
    return 1
  fi
  if ! git merge-base --is-ancestor "$live_commit" "$GITHUB_SHA"; then
    echo "Release $GITHUB_SHA is not a descendant of production $live_commit" >&2
    return 1
  fi
}

case "$1" in
  stage)
    bun run --cwd apps/docs check:starter
    # The production dashboard can auto-assign domains to ordinary production deploys.
    # This explicit deployment always skips that assignment.
    origin=$(vercel deploy --prod --skip-domain --yes --meta "stackEffectReleaseSha=$GITHUB_SHA")
    if [[ ! "$origin" =~ ^https://[a-z0-9.-]+\.vercel\.app$ ]]; then
      echo "Unexpected staged deployment URL: $origin" >&2
      exit 1
    fi
    bypass=()
    if [[ -n ${VERCEL_AUTOMATION_BYPASS_SECRET:-} ]]; then
      bypass=(--header "x-vercel-protection-bypass: $VERCEL_AUTOMATION_BYPASS_SECRET")
    fi
    check_assets "$origin" "${bypass[@]}"
    bun run --cwd apps/docs check:registry "$origin"
    echo "deployment=$origin" >> "$GITHUB_OUTPUT"
    ;;
  promote)
    : "${VERCEL_DEPLOYMENT:?Missing verified deployment}"
    for manifest in apps/cli/package.json packages/author/package.json; do
      name=$(jq -er .name "$manifest")
      version=$(jq -er .version "$manifest")
      # npm can cache an early tarball miss for five minutes.
      retry 25 15 "npm availability for $name@$version" check_npm_package "$name" "$version"
    done
    # A manual rehearsal can only promote the registry already being served.
    if [[ "${GITHUB_EVENT_NAME:-}" == workflow_dispatch && "${RELEASE_PUBLISH:-}" != true ]]; then
      check_assets "$production_origin"
    fi
    check_promotion_order
    vercel promote "$VERCEL_DEPLOYMENT" --scope "$VERCEL_ORG_ID" --yes --timeout 5m
    retry 12 10 "Production registry verification" check_production_registry
    ;;
  *) exit 2 ;;
esac
