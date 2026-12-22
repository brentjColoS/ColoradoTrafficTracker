#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
test_root="$(mktemp -d "${TMPDIR:-/tmp}/ctt-sidecar-test.XXXXXX")"
trap 'rm -rf "$test_root"' EXIT
export TEST_ROOT="$test_root"
mkdir -p "$test_root/bin" "$test_root/source/api-service/src/main/resources/static/dashboard"
printf 'FROM scratch\n' > "$test_root/source/api-service/Dockerfile"
printf '<script src="/dashboard/dashboard.js"></script>\n' > "$test_root/source/api-service/src/main/resources/static/dashboard/index.html"
printf 'fetch("/dashboard-api/traffic/history");\n' > "$test_root/source/api-service/src/main/resources/static/dashboard/dashboard.js"
printf 'const image="/dashboard/road-sign-i25.png";\n' > "$test_root/source/api-service/src/main/resources/static/dashboard/road-sign-display.js"
printf 'private-password=must-not-be-rendered\n' > "$test_root/sidecar.env"

cat > "$test_root/bin/git" <<'EOF'
#!/usr/bin/env bash
set -eu
printf '%s\n' "$*" >> "$TEST_ROOT/git.log"
if [[ "$*" == *" archive "* ]]; then
  tar -c -C "$TEST_ROOT/source" .
elif [[ "$*" == *" cat-file "* ]]; then
  [[ -f "$TEST_ROOT/source/scripts/prepare-winter-watch-sidecar.cjs" ]]
else
  printf 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n'
fi
EOF
cat > "$test_root/bin/docker" <<'EOF'
#!/usr/bin/env bash
set -eu
printf '%s\n' "$*" >> "$TEST_ROOT/docker.log"
case "${1:-} ${2:-}" in
  "--version ") printf 'Docker fixture\n' ;;
  "inspect --format") printf '%s\n' "${TEST_PREVIOUS_IMAGE:-previous-image}" ;;
  "image inspect")
    [[ -f "$TEST_ROOT/image" ]] || exit 1
    if [[ "$*" == *--format* ]]; then cat "$TEST_ROOT/image"; fi
    ;;
  "build --file")
    image=""; context="${!#}"
    for ((i=1;i<=$#;i++)); do
      if [[ "${!i}" == --tag ]]; then j=$((i+1));image="${!j}"; fi
    done
    [[ -f "$context/api-service/Dockerfile" ]]
    if [[ "$image" == *api-old:* ]]; then
      grep -Fq '/dashboard-old/' "$context/api-service/src/main/resources/static/dashboard/index.html"
      grep -Fq '/dashboard-old-api/' "$context/api-service/src/main/resources/static/dashboard/dashboard.js"
      variant=old
    else variant=experimental; fi
    preview="$context/api-service/src/main/resources/static/dashboard/winter-watch/index.html"
    if [[ "$image" == *-sidecar2 ]]; then
      grep -Fq 'winter-watch-geometry' "$preview"
    else
      [[ ! -e "$preview" ]]
    fi
    sha="${image##*:}";sha="${sha%-sidecar*}"
    printf '%s|%s\n' "$sha" "$variant" > "$TEST_ROOT/image"
    printf '%s\n' "$context" > "$TEST_ROOT/build-context"
    ;;
  "compose --project-name")
    printf 'selected-image=%s\n' "$EXPERIMENT_DASHBOARD_IMAGE" >> "$TEST_ROOT/docker.log"
    if [[ "$*" == *" ps --status running "* ]]; then printf '%s' "${TEST_RUNNING_ID:-}"; fi
    if [[ "$*" == *" port "* ]]; then printf '%s\n' "${TEST_PORT:-127.0.0.1:8084}"; fi
    ;;
  *) exit 1 ;;
esac
EOF
cat > "$test_root/bin/curl" <<'EOF'
#!/usr/bin/env bash
set -eu
printf '%s\n' "$*" >> "$TEST_ROOT/curl.log"
if [[ "$*" == --version ]]; then exit 0; fi
[[ "${TEST_CURL_FAILURE:-false}" != true ]] || exit 1
if [[ "$*" == *'/dashboard/winter-watch/'* ]]; then
  [[ "${TEST_WINTER_FAILURE:-false}" != true ]] || exit 1
  printf '<script id="winter-watch-geometry"></script>\n'
  if [[ "${TEST_WINTER_FIXTURE:-false}" != true ]]; then
    printf '<span id="roadside-status"></span><time id="winter-storm-clock"></time>\n'
  fi
fi
EOF
chmod +x "$test_root/bin/"*
cat > "$test_root/bin/python" <<'EOF'
#!/usr/bin/env bash
set -eu
if [[ "${1:-}" != */verify-dashboard-assets.py ]]; then exec python3 "$@"; fi
printf '%s\n' "$*" >> "$TEST_ROOT/assets.log"
if [[ "$*" != *" --origin "* ]]; then
  [[ "${TEST_PACKAGED_FAILURE:-false}" != true ]]
elif [[ "$*" == *" --image preserved-previous-image "* ]]; then
  [[ "${TEST_BASELINE_FAILURE:-false}" != true ]]
else
  [[ "${TEST_CANDIDATE_ASSET_FAILURE:-false}" != true ]]
fi
EOF
chmod +x "$test_root/bin/python"
export DOCKER_BIN="$test_root/bin/docker" GIT_BIN="$test_root/bin/git" CURL_BIN="$test_root/bin/curl" PYTHON_BIN="$test_root/bin/python"
script="$ROOT_DIR/scripts/dashboard-sidecar.sh"

expect_failure() {
  if "$@" > "$test_root/failure.log" 2>&1; then
    printf 'Expected sidecar operation to fail: %s\n' "$*" >&2
    exit 1
  fi
}

expect_failure "$script" production stop "$test_root/sidecar.env"
expect_failure "$script" old start "$test_root/sidecar.env"
if grep -Fq ' up ' "$test_root/docker.log"; then exit 1; fi

for variant in old experimental; do
  rm -f "$test_root/image"
  : > "$test_root/docker.log"
  "$script" "$variant" build
  if grep -Fq 'compose ' "$test_root/docker.log"; then exit 1; fi
  [[ ! -e "$(cat "$test_root/build-context")" ]]
  grep -Fq ' archive ' "$test_root/git.log"
  "$script" "$variant" start "$test_root/sidecar.env"
  "$script" "$variant" stop "$test_root/sidecar.env"
  grep -Fq 'up -d --no-build --wait' "$test_root/docker.log"
  grep -Fq 'down --remove-orphans' "$test_root/docker.log"
  if grep -Eq 'down .*--volumes|image (rm|prune)|volume |--project-name colorado-traffic-tracker ' "$test_root/docker.log"; then exit 1; fi
  "$script" "$variant" config "$test_root/sidecar.env"
  grep -Fq 'config --quiet' "$test_root/docker.log"
  before="$(wc -l < "$test_root/docker.log")"
  "$script" "$variant" build
  if tail -n +"$((before+1))" "$test_root/docker.log" | grep -Fq 'build --file'; then exit 1; fi
done

before="$(wc -l < "$test_root/docker.log")"
cp "$test_root/bin/curl" "$test_root/non-executable-curl"
chmod 600 "$test_root/non-executable-curl"
CURL_BIN="$test_root/non-executable-curl" expect_failure "$script" experimental start "$test_root/sidecar.env"
grep -Fq 'Cannot execute required tool' "$test_root/failure.log"
if tail -n +"$((before+1))" "$test_root/docker.log" | grep -Eq ' up | down '; then exit 1; fi
before="$(wc -l < "$test_root/docker.log")"
"$script" experimental preflight "$test_root/sidecar.env"
if tail -n +"$((before+1))" "$test_root/docker.log" | grep -Eq ' up | down '; then exit 1; fi
before="$(wc -l < "$test_root/docker.log")"
TEST_PACKAGED_FAILURE=true expect_failure "$script" experimental start "$test_root/sidecar.env"
TEST_RUNNING_ID=previous-container TEST_PREVIOUS_IMAGE=preserved-previous-image TEST_BASELINE_FAILURE=true \
  expect_failure "$script" experimental start "$test_root/sidecar.env"
grep -Fq 'no activation was attempted' "$test_root/failure.log"
if tail -n +"$((before+1))" "$test_root/docker.log" | grep -Eq ' up | down '; then exit 1; fi

python3 - "$script" <<'PY'
import http.server
import os
import shutil
import subprocess
import sys
import threading

class Startup(http.server.BaseHTTPRequestHandler):
    readiness = 0
    def do_GET(self):
        if self.path.endswith('/readiness'):
            type(self).readiness += 1
        self.send_response(503 if self.path.endswith('/readiness') and self.readiness < 3 else 200)
        self.end_headers()
        self.wfile.write(b'{"status":"UP"}')
    def log_message(self, *args):
        pass

with http.server.ThreadingHTTPServer(('127.0.0.1', 0), Startup) as server:
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        environment = dict(os.environ, CURL_BIN=shutil.which('curl'), TEST_PORT=f'127.0.0.1:{server.server_port}')
        result = subprocess.run([sys.argv[1], 'experimental', 'start', os.environ['TEST_ROOT']+'/sidecar.env'],
                                env=environment, capture_output=True, text=True, timeout=15)
        assert result.returncode == 0, result.stderr
        assert Startup.readiness == 3
        assert 'restoring' not in result.stderr
    finally:
        server.shutdown()
        thread.join()
PY

TEST_PORT=0.0.0.0:8083 expect_failure "$script" experimental verify "$test_root/sidecar.env"
TEST_CURL_FAILURE=true expect_failure "$script" experimental start "$test_root/sidecar.env"
grep -Fq 'restoring its stopped state' "$test_root/failure.log"
before="$(wc -l < "$test_root/docker.log")"
TEST_RUNNING_ID=previous-container TEST_PREVIOUS_IMAGE=preserved-previous-image TEST_CANDIDATE_ASSET_FAILURE=true \
  expect_failure "$script" experimental start "$test_root/sidecar.env"
grep -Fq 'restoring its previous image' "$test_root/failure.log"
if grep -Fq 'restoration failed verification' "$test_root/failure.log"; then exit 1; fi
[[ "$(grep -Fc 'restoring its previous image' "$test_root/failure.log")" == 1 ]]
[[ "$(tail -n +"$((before+1))" "$test_root/docker.log" | grep -Fc ' up -d ')" == 2 ]]
grep -Fq 'selected-image=preserved-previous-image' "$test_root/docker.log"
[[ "$(grep -Fc -- '--image preserved-previous-image --origin' "$test_root/assets.log")" == 3 ]]
printf 'wrong-revision|experimental\n' > "$test_root/image"
expect_failure "$script" experimental start "$test_root/sidecar.env"
for variant in old experimental; do
  file="$ROOT_DIR/docker-compose.$variant-dashboard.yml"
  grep -Fq 'restart: "no"' "$file"
  grep -Fq 'SPRING_FLYWAY_ENABLED' "$file"
  if grep -Eq 'TOMTOM_|CDOT_|ingest-service:|^  db:|^  routes-service:' "$file"; then exit 1; fi
done
if grep -Fq 'must-not-be-rendered' "$test_root/docker.log"; then exit 1; fi
if grep -Fq 'docker-compose.experimental-weather.yml' "$test_root/docker.log"; then exit 1; fi
EXPERIMENT_WINTER_SNAPSHOT=1 "$script" old config "$test_root/sidecar.env"
if grep -Fq 'docker-compose.experimental-weather.yml' "$test_root/docker.log"; then exit 1; fi
EXPERIMENT_WINTER_SNAPSHOT=1 "$script" experimental config "$test_root/sidecar.env"
grep -Fq 'docker-compose.experimental-weather.yml' "$test_root/docker.log"

mkdir -p "$test_root/source/scripts"
cat > "$test_root/source/scripts/prepare-winter-watch-sidecar.cjs" <<'EOF'
const fs = require('node:fs');
const path = require('node:path');
fs.mkdirSync(path.dirname(process.argv[2]), {recursive: true});
fs.writeFileSync(process.argv[2], '<script id="winter-watch-geometry"></script>');
EOF
rm -f "$test_root/image"
"$script" old build
rm -f "$test_root/image"
"$script" experimental build
"$script" experimental verify "$test_root/sidecar.env"
grep -Fq '/dashboard/winter-watch/' "$test_root/curl.log"
grep -Fq '/dashboard/winter-watch/dec5.html' "$test_root/curl.log"
grep -Fq '/dashboard/winter-watch/dec9.html' "$test_root/curl.log"
TEST_WINTER_FIXTURE=true expect_failure "$script" experimental verify "$test_root/sidecar.env"
grep -Fq 'missing its live weather panel' "$test_root/failure.log"
before="$(wc -l < "$test_root/docker.log")"
TEST_RUNNING_ID=previous-container TEST_PREVIOUS_IMAGE=preserved-previous-image TEST_WINTER_FAILURE=true \
  expect_failure "$script" experimental start "$test_root/sidecar.env"
grep -Fq 'restoring its previous image' "$test_root/failure.log"
[[ "$(tail -n +"$((before+1))" "$test_root/docker.log" | grep -Fc ' up -d ')" == 2 ]]
printf '[test-dashboard-sidecar] ok\n'
