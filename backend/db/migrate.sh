#!/bin/sh
set -eu

case "$DB_APP_PASSWORD" in
    *'
'*|'') echo 'Set a single-line DB_APP_PASSWORD.' >&2; exit 1 ;;
esac
if [ "$PGPASSWORD" = "$DB_APP_PASSWORD" ]; then
    echo 'PostgreSQL migration and runtime passwords must differ.' >&2
    exit 1
fi
if [ "${DEMO_MODE:-true}" != true ]; then
    if [ "${#PGPASSWORD}" -lt 20 ] || [ "${#DB_APP_PASSWORD}" -lt 20 ]; then
        echo 'Live Compose requires distinct PostgreSQL migration and runtime passwords of at least 20 characters.' >&2
        exit 1
    fi
fi

psql -X -v ON_ERROR_STOP=1 --single-transaction \
    -f /migrations/001_initial.sql -f /migrations/002_secure_audit.sql -f /migrations/runtime-role.sql
printf '%s\n%s\n' "$DB_APP_PASSWORD" "$DB_APP_PASSWORD" | psql -X -v ON_ERROR_STOP=1 -c '\password motiv_app'
