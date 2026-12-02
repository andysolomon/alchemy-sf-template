#!/usr/bin/env bash
# Inject secrets into the child environment. Secret values are never argv.
#
#   INFISICAL_ENV=dev INFISICAL_PROJECT_ID=<project-id> ./scripts/with-infisical.sh npm run plan
#
# The project id is an Infisical CLI flag, read from the environment so it is
# not committed. It is not a credential. When INFISICAL_PROJECT_ID is unset,
# the command runs with the environment it already has (a laptop .env loaded
# by infra/env.ts, or variables your shell already exported).

set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "usage: scripts/with-infisical.sh <command> [args...]" >&2
  exit 2
fi

if [[ -n "${INFISICAL_PROJECT_ID:-}" ]]; then
  if ! command -v infisical >/dev/null 2>&1; then
    echo "with-infisical: INFISICAL_PROJECT_ID is set but the infisical CLI is not on PATH." >&2
    echo "with-infisical: install Infisical, or unset INFISICAL_PROJECT_ID to use the current environment." >&2
    exit 1
  fi
  exec infisical run \
    --projectId "${INFISICAL_PROJECT_ID}" \
    --env "${INFISICAL_ENV:-dev}" \
    -- "$@"
fi

exec "$@"
