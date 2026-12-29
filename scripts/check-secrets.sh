#!/usr/bin/env bash
set -euo pipefail
# Only exit codes and fixed messages are emitted. Never publish matching lines or paths.
pattern='AIza[0-9A-Za-z_-]{20,}|BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY|ya29\.[0-9A-Za-z_-]+|gh[pousr]_[0-9A-Za-z]{20,}|github_pat_[0-9A-Za-z_]{30,}|AKIA[0-9A-Z]{16}|xox[baprs]-[0-9A-Za-z-]{10,}|eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{12,}'
pass_pattern='TEACHER_ACCESS_PASSPHRASE[[:space:]]*[:=][[:space:]]*["'\'']?[^"'\''[:space:]$#]{4,}'

status=0
git grep -I -q -E "$pattern" -- . >/dev/null 2>&1 || status=$?
if [ "$status" -eq 0 ]; then
  echo 'Potential credential detected; inspect privately.' >&2
  exit 1
elif [ "$status" -ne 1 ]; then
  echo 'Secret scan could not complete; refusing to pass.' >&2
  exit 2
fi

pass_out="$(git grep -I -E "$pass_pattern" -- . ':!scripts/check-secrets.sh' 2>/dev/null || true)"
if [ -n "$pass_out" ]; then
  # Allow ONLY exact Google Secret Manager binding references (NAME=NAME:version)
  filtered="$(printf '%s\n' "$pass_out" | grep -v -E 'TEACHER_ACCESS_PASSPHRASE=TEACHER_ACCESS_PASSPHRASE:[A-Za-z0-9_-]+' || true)"
  if [ -n "$filtered" ]; then
    echo 'Potential hardcoded passphrase detected; inspect privately.' >&2
    exit 1
  fi
fi

echo 'Tracked-text secret pattern scan clean.'
