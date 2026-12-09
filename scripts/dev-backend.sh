#!/usr/bin/env bash
# Local backend for dashboard testing: SeaweedFS S3 (:9000) + Alba API (:8080).
# MySQL (:3306) and Redis (:6379) come from DBngin and must already be running (never touched here).
#   scripts/dev-backend.sh start|stop|status
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SEED="${ALBA_SEED_DIR:-$ROOT/.seed}"
BACKEND_DIR="${ALBA_BACKEND_DIR:-$ROOT/../AplikasiAlba-Backend}"
MYSQL_BIN="${MYSQL_BIN:-$(brew --prefix mysql-client@8.4 2>/dev/null)/bin/mysql}"
MYSQL_ADMIN=(-h127.0.0.1 -P3306 -uroot ${MYSQL_ROOT_PASSWORD:+-p"$MYSQL_ROOT_PASSWORD"})
S3_URL=http://localhost:9000
API_URL=http://localhost:8080

mkdir -p "$SEED"

# True only if the pidfile's pid is running AND its command line is ours (a pid reused by an unrelated
# process after a reboot/crash is stale: drop the pidfile, never signal it).
alive() {
  local f="$1" pid want cmd
  [[ -f "$f" ]] || return 1
  case "$(basename "$f" .pid)" in
    backend) want="$SEED/api" ;;
    seaweed) want="weed server -dir=$SEED/s3" ;;
    *) return 1 ;;
  esac
  pid="$(cat "$f")"
  cmd="$(ps -p "$pid" -o command= 2>/dev/null || true)"
  [[ "$cmd" == "$want"* ]] && return 0
  rm -f "$f"
  return 1
}
port_open() { nc -z 127.0.0.1 "$1" 2>/dev/null; }
rand() { openssl rand -base64 "$1" | tr -d '\n'; }

# KEY=value from a file ('' if missing)
envval() { [[ -f "$2" ]] && sed -n "s/^$1=//p" "$2" | head -n1 || true; }

ensure_secrets() {
  local f="$SEED/backend.env"
  [[ -f "$f" ]] || : >"$f"
  for pair in "JWT_ACCESS_SECRET:48" "ENCRYPTION_KEY:32"; do
    local k="${pair%%:*}" n="${pair##*:}"
    [[ -n "$(envval "$k" "$f")" ]] || echo "$k=$(rand "$n")" >>"$f"
  done
  # BFF secret: shell env > .dev.vars > generate (and write .dev.vars for the dashboard)
  local bff="${ALBA_BFF_SHARED_SECRET:-$(envval ALBA_BFF_SHARED_SECRET "$ROOT/.dev.vars")}"
  if [[ -z "$bff" ]]; then
    bff="$(rand 48)"
    if [[ -f "$ROOT/.dev.vars" ]] && grep -q '^ALBA_BFF_SHARED_SECRET=' "$ROOT/.dev.vars"; then
      sed -i '' "s|^ALBA_BFF_SHARED_SECRET=.*|ALBA_BFF_SHARED_SECRET=$bff|" "$ROOT/.dev.vars"
    else
      printf 'ALBA_BFF_SHARED_SECRET=%s\n' "$bff" >>"$ROOT/.dev.vars"
    fi
    grep -q '^ALBA_API_BASE_URL=' "$ROOT/.dev.vars" || echo "ALBA_API_BASE_URL=$API_URL/api/v1" >>"$ROOT/.dev.vars"
  fi
  sed -i '' '/^BFF_SHARED_SECRET=/d' "$f"
  echo "BFF_SHARED_SECRET=$bff" >>"$f"
}

load_env() {
  set -a
  # shellcheck disable=SC1091
  . "$SEED/backend.env"
  set +a
  export APP_ENV=development PORT=8080 PUBLIC_BASE_URL=$API_URL
  export DATABASE_URL='mysql://alba:alba@127.0.0.1:3306/alba'
  export REDIS_URL='redis://127.0.0.1:6379/0'
  export MIGRATE_ON_START=true RUN_JOBS=true
  export CORS_ALLOWED_ORIGINS='http://localhost:3000,http://localhost:8787'
  export SMTP_USERNAME= SMTP_PASSWORD= EMAIL_FROM='Alba <dev@alba.test>'
  export R2_ACCESS_KEY_ID=dev R2_SECRET_ACCESS_KEY=dev R2_BUCKET_NAME=alba
  export R2_ENDPOINT=$S3_URL R2_PUBLIC_BASE_URL=$S3_URL/alba
}

start() {
  [[ -d "$BACKEND_DIR" ]] || { echo "backend not found: $BACKEND_DIR (set ALBA_BACKEND_DIR)" >&2; exit 1; }
  port_open 3306 || { echo "MySQL not running on 127.0.0.1:3306. Start the MySQL engine in DBngin first." >&2; exit 1; }
  port_open 6379 || { echo "Redis not running on 127.0.0.1:6379. Start the Redis engine in DBngin first." >&2; exit 1; }
  [[ -x "$MYSQL_BIN" ]] || { echo "mysql client missing: brew install mysql-client@8.4" >&2; exit 1; }
  command -v weed >/dev/null || { echo "SeaweedFS missing: brew install seaweedfs" >&2; exit 1; }

  ensure_secrets
  load_env

  # MySQL: database + user (idempotent, never drops).
  "$MYSQL_BIN" "${MYSQL_ADMIN[@]}" -e "
    CREATE DATABASE IF NOT EXISTS alba CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    CREATE USER IF NOT EXISTS 'alba'@'%' IDENTIFIED BY 'alba';
    CREATE USER IF NOT EXISTS 'alba'@'localhost' IDENTIFIED BY 'alba';
    GRANT ALL PRIVILEGES ON alba.* TO 'alba'@'%';
    GRANT ALL PRIVILEGES ON alba.* TO 'alba'@'localhost';" \
    || { echo "cannot reach MySQL as root (set MYSQL_ROOT_PASSWORD if root has a password)" >&2; exit 1; }

  # SeaweedFS S3. Volume server moved off :8080 (the API's port).
  if ! alive "$SEED/seaweed.pid"; then
    port_open 9000 && { echo "port 9000 already in use by something else" >&2; exit 1; }
    mkdir -p "$SEED/s3"
    nohup weed server -dir="$SEED/s3" -ip=127.0.0.1 -s3 -s3.port=9000 -volume.port=8085 \
      -master.volumeSizeLimitMB=256 >"$SEED/seaweed.log" 2>&1 &
    echo $! >"$SEED/seaweed.pid"
  fi
  for _ in $(seq 60); do port_open 9000 && break; sleep 0.5; done
  port_open 9000 || { echo "SeaweedFS S3 did not start; see $SEED/seaweed.log" >&2; exit 1; }
  # Bucket creation can race the volume layout warming up: retry until 200.
  for _ in $(seq 40); do
    code=$(curl -s -o /dev/null -w '%{http_code}' -X PUT "$S3_URL/alba" || true)
    [[ "$code" == 200 || "$code" == 409 ]] && break
    sleep 0.5
  done
  [[ "$code" == 200 || "$code" == 409 ]] || { echo "bucket alba not created (last HTTP $code)" >&2; exit 1; }

  # Backend: build into .seed (nothing written to the backend repo), migrate, run.
  (cd "$BACKEND_DIR" && go build -o "$SEED/api" ./cmd/api && go build -o "$SEED/migrate" ./cmd/migrate)
  "$SEED/migrate" up
  if ! alive "$SEED/backend.pid"; then
    nohup "$SEED/api" >"$SEED/backend.log" 2>&1 &
    echo $! >"$SEED/backend.pid"
  fi
  for _ in $(seq 60); do
    curl -fs "$API_URL/readyz" >/dev/null 2>&1 && { echo "backend ready: $API_URL (log: $SEED/backend.log)"; return; }
    alive "$SEED/backend.pid" || { echo "backend exited; see $SEED/backend.log" >&2; exit 1; }
    sleep 0.5
  done
  echo "backend not ready after 30s; see $SEED/backend.log" >&2; exit 1
}

stop_pid() {
  local name="$1" f="$SEED/$1.pid"
  if alive "$f"; then
    kill "$(cat "$f")" 2>/dev/null || true
    for _ in $(seq 20); do alive "$f" || break; sleep 0.25; done
    alive "$f" && kill -9 "$(cat "$f")" 2>/dev/null || true
    echo "stopped $name"
  fi
  rm -f "$f"
}

status() {
  for n in backend seaweed; do
    if alive "$SEED/$n.pid"; then echo "$n: running (pid $(cat "$SEED/$n.pid"))"; else echo "$n: stopped"; fi
  done
  port_open 3306 && echo "mysql (DBngin): up" || echo "mysql (DBngin): DOWN"
  port_open 6379 && echo "redis (DBngin): up" || echo "redis (DBngin): DOWN"
  curl -fs "$API_URL/readyz" 2>/dev/null || echo "readyz: unreachable"
  echo
}

case "${1:-}" in
  start) start ;;
  stop) stop_pid backend; stop_pid seaweed ;;
  status) status ;;
  *) echo "usage: $0 start|stop|status" >&2; exit 2 ;;
esac
