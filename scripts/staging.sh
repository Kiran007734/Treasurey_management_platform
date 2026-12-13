#!/bin/sh
set -eu
: "${FLOW_STAGING_ORIGIN:?Set the approved staging HTTPS origin}"
: "${COMPOSE_PROJECT_NAME:?Set the isolated staging Compose project}"
test "${FLOW_ENVIRONMENT:-}" = staging
test "$FLOW_STAGING_ORIGIN" = "${NEXT_PUBLIC_APP_URL:?}"
case "$FLOW_STAGING_ORIGIN" in https://*) ;; *) exit 2 ;; esac
compose() { docker compose --env-file /dev/null -f docker-compose.yml -f compose.staging.yml "$@"; }
case "${1:-check}" in
  check)
    node --input-type=module -e 'const o = process.env.FLOW_STAGING_ORIGIN; if (new URL(o).origin !== o) process.exit(1)' 2>/dev/null
    FLOW_DEPLOYMENT_PREFLIGHT=true npm run deployment:preflight
    test -f "${FLOW_TLS_CERT_FILE:?}"
    test -r "$FLOW_TLS_CERT_FILE"
    test -f "${FLOW_TLS_KEY_FILE:?}"
    test -r "$FLOW_TLS_KEY_FILE"
    compose config --quiet
    test -n "${FLOW_MONITOR_SECRET:?Monitor credentials required}"
    ;;
  deploy)
    test "${FLOW_APPROVED_STAGING_ORIGIN:-}" = "$FLOW_STAGING_ORIGIN"
    sh scripts/staging.sh check
    test -n "${FLOW_STAGING_BACKUP_REFERENCE:?Record verified staging restore point or fresh target approval}"
    compose build
    compose up -d
    compose run --rm --no-deps migrate node node_modules/prisma/build/index.js migrate status
    sh scripts/staging.sh health
    compose exec -T monitor node scripts/check-operations.mjs
    ;;
  health)
    node scripts/staging-health.mjs
    ;;
  *) exit 2 ;;
esac
