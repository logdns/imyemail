#!/bin/sh
set -eu
umask 077

: "${IMYEMAIL_DB_PATH:=/data/imyemail.db}"
: "${IMYEMAIL_RSPAMD_DKIM_DIR:=/var/lib/rspamd/dkim}"
: "${IMYEMAIL_RSPAMD_DKIM_SYNC_SECONDS:=60}"

if id _rspamd >/dev/null 2>&1; then
  group=_rspamd
else
  group=rspamd
fi

# Only the sync process writes keys. Rspamd needs read access for signing.
[ ! -L "$IMYEMAIL_RSPAMD_DKIM_DIR" ] || exit 1
install -d -o root -g "$group" -m 0750 "$IMYEMAIL_RSPAMD_DKIM_DIR"

sync_keys() {
  [ -f "$IMYEMAIL_DB_PATH" ] || return 0
  sqlite3 -readonly -separator '|' "$IMYEMAIL_DB_PATH" "SELECT name, dkim_selector, dkim_private_key FROM domains WHERE status='active';" | while IFS='|' read -r domain selector private_key; do
    [ -n "$domain" ] || continue
    [ -n "$selector" ] || selector=imyemail
    case "$domain.$selector" in
      *[!a-zA-Z0-9._-]*) continue ;;
    esac
    keyfile="$IMYEMAIL_RSPAMD_DKIM_DIR/${domain}.${selector}.key"
    tmpfile=$(mktemp "$IMYEMAIL_RSPAMD_DKIM_DIR/.dkim.XXXXXXXX") || return 1
    if printf '%s' "$private_key" | base64 -d > "$tmpfile" &&
       [ -s "$tmpfile" ] && chgrp "$group" "$tmpfile" && chmod 0640 "$tmpfile" &&
       mv -fT "$tmpfile" "$keyfile"; then
      continue
    fi
    rm -f "$tmpfile"
    echo 'DKIM key sync failed; keeping previous key' >&2
  done
}

if [ "${1:-}" = "--once" ]; then
  sync_keys
  exit 0
fi

while true; do
  sync_keys || true
  sleep "$IMYEMAIL_RSPAMD_DKIM_SYNC_SECONDS"
done
