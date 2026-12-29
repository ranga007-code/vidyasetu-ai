#!/usr/bin/env bash
set -euo pipefail
# Only exit codes and fixed messages are emitted. Never publish matching lines or paths.
status=0
git grep -I -q -E 'AIza[0-9A-Za-z_-]{20,}|BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY|ya29\.[0-9A-Za-z_-]+|gh[pousr]_[0-9A-Za-z]{20,}|github_pat_[0-9A-Za-z_]{30,}|AKIA[0-9A-Z]{16}|xox[baprs]-[0-9A-Za-z-]{10,}|eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{12,}|TEACHER_ACCESS_PASSPHRASE\s*[:=]\s*["'\'']?[^"'\''\s$#]{4,}' -- . >/dev/null 2>&1 || status=$?
case "$status" in
  0) echo 'Potential credential detected; inspect privately.' >&2; exit 1 ;;
  1) echo 'Tracked-text secret pattern scan clean.' ;;
  *) echo 'Secret scan could not complete; refusing to pass.' >&2; exit 2 ;;
esac
