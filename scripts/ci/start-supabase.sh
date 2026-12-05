#!/usr/bin/env bash
# CI only: start the local Supabase stack, retrying when the runner fails to start it.
#
# Seen on GitHub's runners: the image registry answers "Rate exceeded" to a pull, and the CLI is left with some
# containers started, so the next attempt fails with "address already in use". Each retry therefore stops and
# removes everything first, then waits longer before starting again. A real failure (a broken migration) fails on
# every attempt and still fails the job, with the CLI's own message.
set -uo pipefail

EXCLUDE="studio,imgproxy,edge-runtime,logflare,vector,realtime,supavisor"
ATTEMPTS=${SUPABASE_START_ATTEMPTS:-3}

for attempt in $(seq 1 "$ATTEMPTS"); do
  echo "::group::supabase start (attempt $attempt of $ATTEMPTS)"
  if pnpm exec supabase start -x "$EXCLUDE"; then
    echo "::endgroup::"
    exit 0
  fi
  echo "::endgroup::"
  if [ "$attempt" -eq "$ATTEMPTS" ]; then
    echo "::error::Local Supabase did not start after $ATTEMPTS attempts."
    exit 1
  fi
  wait_s=$((attempt * 30))
  echo "::warning::Local Supabase did not start (attempt $attempt). Cleaning up, then retrying in ${wait_s}s."
  pnpm exec supabase stop --no-backup || true
  # Containers the CLI may have left behind, holding the ports.
  docker ps -aq --filter "label=com.supabase.cli.project=getfit" | xargs -r docker rm -f || true
  sleep "$wait_s"
done
