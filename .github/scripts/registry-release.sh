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
  local asset
  for asset in registry/v1/{catalog,labs,author}.json schemas/v1/stack.effect.schema.json; do
    if ! curl -fsS --max-time 30 "$@" "$origin/$asset" | cmp "apps/docs/public/$asset" -; then
      echo "Registry asset differs from the release build at $origin/$asset" >&2
      return 1
    fi
  done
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
      for attempt in {1..12}; do
        latest=$(npm view "$name@latest" version --prefer-online) || latest=
        if [[ "$latest" == "$version" ]]; then break; fi
        sleep 5
      done
      if [[ "$latest" != "$version" ]]; then
        echo "Expected $name@$version on npm latest, found $latest" >&2
        exit 1
      fi
    done
    # A manual rehearsal can only promote the registry already being served.
    if [[ "${GITHUB_EVENT_NAME:-}" == workflow_dispatch ]]; then
      check_assets "$production_origin"
    fi
    check_promotion_order
    vercel promote "$VERCEL_DEPLOYMENT" --scope "$VERCEL_ORG_ID" --yes --timeout 5m
    check_assets "$production_origin"
    bun run --cwd apps/docs check:registry "$production_origin"
    ;;
  *) exit 2 ;;
esac
