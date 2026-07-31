#!/usr/bin/env bash
# UNSUPPORTED EXAMPLE — see README.md in this directory.
#
# Polls a centralized exchange's balance endpoint and appends one row to
# equity.csv. You own this file and the key it reads; record-kit never sees
# either. Adapt the three marked lines to your venue and you're done.
#
# Every venue differs in: the endpoint path, the auth scheme (most want a
# signed request, not a bare header — check their docs), and where the
# number lives in the response. Nothing else here changes.
#
#   chmod +x cex-poll.sh
#   crontab -e   →   0 * * * * /path/to/cex-poll.sh
set -euo pipefail

OUT="${OUT:-$HOME/equity.csv}"
API_KEY="${EXCHANGE_API_KEY:?set EXCHANGE_API_KEY (READ-ONLY key — never one with trade or withdrawal rights)}"

# --- adapt these three to your venue -----------------------------------
ENDPOINT="https://api.example-exchange.com/v5/account/balance"
AUTH_HEADER="X-API-KEY: ${API_KEY}"
JQ_PATH='.result.totalEquity'          # where the number is in the response
# -----------------------------------------------------------------------

response="$(curl -fsS -H "${AUTH_HEADER}" "${ENDPOINT}")"
equity="$(printf '%s' "${response}" | jq -r "${JQ_PATH}")"

# Refuse to write garbage: a failed parse must not land in the record as 0,
# null, or an empty field — that would silently corrupt the curve.
case "${equity}" in
  ''|null|0) echo "cex-poll: refusing to append implausible equity '${equity}'" >&2; exit 1 ;;
esac

# Header on first run only.
[ -s "${OUT}" ] || echo "timestamp,equity,flow" > "${OUT}"

# flow is 0 for a routine poll. On a day you deposit or withdraw, add that
# signed amount by hand (or wire in your venue's transfer endpoint) —
# leaving it 0 turns the transfer into a fake gain or loss. See README.md.
printf '%s,%s,0\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "${equity}" >> "${OUT}"
