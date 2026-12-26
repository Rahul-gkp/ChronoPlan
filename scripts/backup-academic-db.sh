#!/usr/bin/env bash
# Optional operator-run PostgreSQL public-schema logical backup.
# Never run in the frontend or commit backup output. Requires pg_dump/pg_restore
# and a preconfigured private PostgreSQL service (PGSERVICE/.pgpass).
set -euo pipefail
umask 077
: "${CP_BACKUP_DIR:?Set CP_BACKUP_DIR to an absolute private directory outside all repositories}"
: "${PGSERVICE:?Set PGSERVICE to an already configured private PostgreSQL service name}"
case "$CP_BACKUP_DIR" in /*) ;; *) echo "Backup directory must be absolute." >&2;exit 2;; esac
command -v pg_dump >/dev/null || { echo "Install the PostgreSQL client tools." >&2;exit 2; }
command -v pg_restore >/dev/null || { echo "Install pg_restore to verify the archive." >&2;exit 2; }
# Require an existing private operator-created directory and disallow symlinks.
# Never change permission on a user-specified existing directory.
[[ -d "$CP_BACKUP_DIR" && ! -L "$CP_BACKUP_DIR" && -O "$CP_BACKUP_DIR" ]] || { echo "Create an owner-controlled, non-symlink private backup directory first." >&2;exit 2; }
mode="$(stat -c %a "$CP_BACKUP_DIR" 2>/dev/null || stat -f %Lp "$CP_BACKUP_DIR")"
[[ "$mode" == "700" ]] || { echo "Backup directory permissions must be 0700." >&2;exit 2; }
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
tmp="$(mktemp "$CP_BACKUP_DIR/.chronoplan-academic-$stamp-XXXXXX")"
cleanup(){ rm -f -- "$tmp"; }
trap cleanup EXIT
pg_dump --schema=public --format=custom --file="$tmp" || { echo "Database dump failed; no completed archive kept." >&2;exit 1; }
pg_restore --list "$tmp" >/dev/null
# No clobber if two scheduled invocations share a timestamp.
final="$CP_BACKUP_DIR/chronoplan-academic-$stamp-${tmp##*-}.dump"
ln -- "$tmp" "$final"
rm -f -- "$tmp"
trap - EXIT
printf 'Created private PostgreSQL public-schema archive: %s\n' "$final"
