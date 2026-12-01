#!/usr/bin/env bash
# e01s03's release check, in two modes that share nothing but this file:
#   upstream  replays upstream-commits.txt on the current upstream/main in a private clone and runs e01s01's tests there
#   smoke     drives a real pi through an isolated hc and Ovis server: GET, a model change, then an effort change
# Everything either mode starts lives under one private folder in ~/.cache/ovis-tmp and is removed on exit, whatever
# the outcome; a failed cleanup fails the check. It never touches the user's hc, herdr, pi profile or services.
set -euo pipefail

HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO=$(git -C "$HERE" rev-parse --show-toplevel)
MANIFEST="$HERE/upstream-commits.txt"
SCRATCH_PARENT="$HOME/.cache/ovis-tmp"
E01S01_TESTS=(integrations/pi-ask.test.ts scripts/install-pi-integration.test.ts scripts/server-artifact.test.ts server/pi.test.ts
  server/dialogs/pi-ask-user-route.test.ts server/agent-tools/drivers server/pane-model.test.ts src/components/ComposerModel.test.tsx
  server/conventions.test.ts src/conventions.test.ts scripts/conventions.test.ts)

ROOT=""
STEP="start"
CLEANUPS=()

log() { printf '[verify-release %s] %s\n' "$MODE" "$*" >&2; }
fail() { log "FAIL at $STEP: $*"; exit 1; }
step() { STEP=$1; log "== $1"; }
# the private paths are shown relative to the scratch root, never as the user's home
redact() { sed -e "s#${ROOT:-/nonexistent}#<scratch>#g" -e "s#$HOME#~#g"; }

cleanup() {
  local status=$? failed=0
  trap - EXIT INT TERM
  if (( status != 0 )) && [[ $MODE == smoke && -n "$ROOT" ]]; then show_logs || true; fi
  for (( at=${#CLEANUPS[@]}-1; at>=0; at-- )); do
    eval "${CLEANUPS[$at]}" || { log "cleanup failed: ${CLEANUPS[$at]}"; failed=1; }
  done
  if [[ -n "$ROOT" ]]; then
    rm -rf "$ROOT" || true
    [[ -e "$ROOT" ]] && { log "cleanup failed: the scratch folder is still there"; failed=1; }
  fi
  if (( status == 0 && failed == 0 )); then log "PASS"; exit 0; fi
  (( status == 0 )) && status=1
  log "FAILED (exit $status, last step: $STEP)"
  exit "$status"
}

scratch() {
  mkdir -p "$SCRATCH_PARENT"
  ROOT=$(mktemp -d "$SCRATCH_PARENT/$1.XXXXXX")
  chmod 700 "$ROOT"
  export TMPDIR="$ROOT/tmp"
  mkdir -m 700 "$TMPDIR"
}

# ---------------------------------------------------------------------------------------------- upstream

upstream() {
  step "read the manifest"
  mapfile -t commits < <(grep -Ev '^[[:space:]]*(#|$)' "$MANIFEST" | awk '{print $1}')
  (( ${#commits[@]} > 0 )) || fail "no commits in upstream-commits.txt"
  for commit in "${commits[@]}"; do
    [[ $commit =~ ^[0-9a-f]{40}$ ]] || fail "not a full commit id: $commit"
    git -C "$REPO" cat-file -e "$commit^{commit}" || fail "unknown commit $commit"
  done

  scratch e01up
  step "clone privately, with the local commits' objects"
  git clone --quiet --shared --no-checkout "$(git -C "$REPO" rev-parse --path-format=absolute --git-common-dir)" "$ROOT/repo"
  local url
  url=$(git -C "$REPO" remote get-url upstream)
  [[ $url == *"devswha/ovis"* ]] || fail "the upstream remote is not devswha/ovis"
  step "fetch upstream main (read only)"
  git -C "$ROOT/repo" fetch --quiet --no-tags "$url" main
  local base
  base=$(git -C "$ROOT/repo" rev-parse FETCH_HEAD)
  log "upstream base: $base $(git -C "$ROOT/repo" log -1 --format=%s "$base")"

  step "detached worktree of upstream/main"
  git -C "$ROOT/repo" worktree add --quiet --detach "$ROOT/wt" "$base"
  local wt="$ROOT/wt"
  step "cherry-pick the upstream-ready commits in order"
  local replayed=()
  # the private clone has no identity of its own: commit the replay as the fork's own committer
  local who=(-c "user.name=$(git -C "$REPO" config user.name)" -c "user.email=$(git -C "$REPO" config user.email)")
  for commit in "${commits[@]}"; do
    git -C "$wt" "${who[@]}" -c core.hooksPath=/dev/null cherry-pick --allow-empty-message "$commit" >/dev/null \
      || { git -C "$wt" status --short | redact >&2; fail "cherry-pick of $commit does not apply on $base"; }
    replayed+=("$(git -C "$wt" rev-parse HEAD)")
    log "picked $commit -> ${replayed[-1]}"
  done
  # only that set: the worktree is upstream/main plus exactly these commits, in this order
  local picked
  picked=$(git -C "$wt" rev-list --reverse "$base..HEAD" | tr '\n' ' ')
  [[ "$picked" == "${replayed[*]} " ]] || fail "the replay holds other commits than the manifest's"
  [[ -z "$(git -C "$wt" status --porcelain)" ]] || fail "the replay left changes in the worktree"
  [[ "$(git -C "$wt" log --format=%s "$base..HEAD")" == "$(for c in "${commits[@]}"; do git -C "$REPO" log -1 --format=%s "$c"; done | tac)" ]] \
    || fail "the replayed subjects differ from the manifest's"

  step "bun install --frozen-lockfile"
  (cd "$wt" && bun install --frozen-lockfile --silent) || fail "bun install"
  step "e01s01 tests and conventions on the replay"
  local tests=0
  (cd "$wt" && bun test "${E01S01_TESTS[@]}") >"$ROOT/test.log" 2>&1 || tests=$?
  redact <"$ROOT/test.log" | tail -n 25 >&2
  (( tests == 0 )) || fail "bun test exited $tests"
  log "upstream base $base + ${#replayed[@]} commits: e01s01 tests passed"
  printf 'upstream base: %s\n' "$base"
  for at in "${!commits[@]}"; do printf 'replayed: %s -> %s\n' "${commits[$at]}" "${replayed[$at]}"; done
  printf 'tests: bun test %s -> exit 0\n' "${E01S01_TESTS[*]}"
}

# ---------------------------------------------------------------------------------------------- smoke

# two local reasoning models on a loopback address nobody serves, with a dummy key: pi lists and switches them, and no
# prompt is ever sent
PROVIDER=e01smoke
FIRST=$PROVIDER/alpha
SECOND=$PROVIDER/beta
INITIAL_LEVEL=low
# what pi-ai's getSupportedThinkingLevels gives a custom reasoning model
EXPECTED_LEVELS='["off","minimal","low","medium","high"]'
WAIT_S=30

OVIS_PID=""
CORE_PIDS=()
TOKEN=""
BASE_URL=""

# what every process this check starts runs with: nothing of the user's hc, herdr, pi or session, only the scratch's
isolated_env() {
  local path
  path=$(tr ':' '\n' <<<"$PATH" | grep -v '/\.pi/' | paste -sd:)
  ENV=(env -i "HOME=$HOME" "PATH=$path" "USER=$USER" "LOGNAME=${LOGNAME:-$USER}" "SHELL=/bin/bash" "LANG=${LANG:-C.UTF-8}"
    "TERM=xterm-256color" "TMPDIR=$TMPDIR"
    "PI_CODING_AGENT_DIR=$ROOT/pi" "PI_OFFLINE=1" "OVIS_TELEMETRY=0"
    "HC_SESSION=e01smoke-$$" "HC_SOCKET=$ROOT/hc/run/hc.sock"
    "XDG_STATE_HOME=$ROOT/hc/state" "XDG_CONFIG_HOME=$ROOT/hc/config" "XDG_RUNTIME_DIR=$ROOT/hc/run")
}
hc_() { "${ENV[@]}" "$HC" "$@"; }

# poll `check` (a function) until it succeeds or the deadline passes
until_ok() {
  local label=$1 check=$2 deadline=$((SECONDS + WAIT_S))
  until "$check"; do
    (( SECONDS < deadline )) || fail "no $label within ${WAIT_S}s"
    sleep 0.25
  done
}

# the processes this check started carry its scratch root in their environment; nothing else does
ours() {
  local found=() proc
  for proc in /proc/[0-9]*; do
    [[ ${proc#/proc/} == "$$" ]] && continue
    grep -qzF "HC_SOCKET=$ROOT/hc/run/hc.sock" "$proc/environ" 2>/dev/null && found+=("${proc#/proc/}")
  done
  echo "${found[*]}"
}

stop_ovis() {
  [[ -n "$OVIS_PID" ]] || return 0
  kill "$OVIS_PID" 2>/dev/null || true
  local deadline=$((SECONDS + 10))
  while kill -0 "$OVIS_PID" 2>/dev/null; do
    (( SECONDS < deadline )) || { kill -9 "$OVIS_PID" 2>/dev/null; break; }
    sleep 0.2
  done
  ! kill -0 "$OVIS_PID" 2>/dev/null
}

stop_hc() {
  hc_ server stop >/dev/null 2>&1 || log "hc server stop failed"
  local deadline=$((SECONDS + 10)) pid
  for pid in "${CORE_PIDS[@]}"; do
    while kill -0 "$pid" 2>/dev/null; do
      (( SECONDS < deadline )) || { kill -9 "$pid" 2>/dev/null; break; }
      sleep 0.2
    done
    ! kill -0 "$pid" 2>/dev/null || return 1
  done
}

# whatever is left of this check's processes (an hc connect, pi) is ended; one that will not end fails the check
sweep() {
  local left
  left=$(ours)
  [[ -z "$left" ]] && return 0
  # shellcheck disable=SC2086
  kill $left 2>/dev/null || true
  sleep 1
  left=$(ours)
  # shellcheck disable=SC2086
  [[ -z "$left" ]] || { kill -9 $left 2>/dev/null; sleep 0.5; left=$(ours); }
  [[ -z "$left" ]] || { log "processes left: $left"; return 1; }
}

show_logs() {
  [[ -f "$ROOT/log/ovis.log" ]] && { log "Ovis log (last lines):"; tail -n 20 "$ROOT/log/ovis.log" | redact_all >&2; }
  [[ -n "${ADDRESS:-}" ]] && { log "pi's screen (last lines):"; hc_ read "$ADDRESS" 2>/dev/null | grep -v '^[[:space:]]*$' | tail -n 8 | redact_all >&2; }
  return 0
}
redact_all() { redact | sed -e "s#${TOKEN:-<no-token>}#<token>#g" -e "s#${TAILNET_IP:-<no-ip>}#<tailnet-ip>#g"; }

# ---- the HTTP calls: bearer auth, and the machine header on POST. curl reads the token from a private file, as its
# command line is readable by every user of this PC.
CODE=""
BODY=""
api() {
  local method=$1 path=$2 data=${3:-}
  local args=(-sS -o "$ROOT/log/body" -w '%{http_code}' --max-time 15 -H "@$ROOT/log/auth" -X "$method")
  [[ $method == POST ]] && args+=(-H 'content-type: application/json' -H 'x-herdr-machine: 1' --data "$data")
  CODE=$(curl "${args[@]}" "$BASE_URL$path") || fail "$method $path: curl failed"
  BODY=$(cat "$ROOT/log/body")
}
expect_json() {
  local what=$1 filter=$2
  jq -e "$filter" <<<"$BODY" >/dev/null || fail "$what: $(jq -c . <<<"$BODY" 2>/dev/null || echo "$BODY") does not satisfy $filter"
}
get_model() { api GET "/api/pane/model?pane_id=$ADDRESS"; }

# pi's own footer, the last line on its screen: `<model id> • <thinking level>`
footer() { hc_ read "$ADDRESS" | sed -e 's/[[:space:]]*$//' | grep -v '^$' | tail -n 1; }
FOOTER_WANT=""
# nothing is typed into pi: the bridge asks pi for the repaint that shows a change, which pi does not do by itself
footer_shows() { [[ "$(footer)" =~ (^|[[:space:]])${FOOTER_WANT}$ ]]; }
expect_footer() {
  FOOTER_WANT="${1#"$PROVIDER/"} • $2"
  until_ok "pi footer showing '$FOOTER_WANT'" footer_shows
  log "pi's footer: $(footer | sed 's/^ *//' | redact_all)"
}

smoke() {
  for tool in bun pi hc jq curl python3 openssl tailscale; do command -v "$tool" >/dev/null || fail "$tool is not installed"; done
  HC=$(readlink -f "$(command -v hc)")
  TAILNET_IP=$(tailscale ip -4 | head -n 1)
  [[ -n "$TAILNET_IP" ]] || fail "no Tailscale address"
  scratch e01sm
  mkdir -m 700 "$ROOT/pi" "$ROOT/proj" "$ROOT/hc" "$ROOT/hc/state" "$ROOT/hc/config" "$ROOT/hc/run" "$ROOT/ovis" "$ROOT/log"
  isolated_env
  CLEANUPS+=(sweep)
  local changed
  changed=$(git -C "$REPO" status --porcelain -- . ':!specs')
  [[ -z "$changed" ]] || fail "the checkout has uncommitted changes outside specs/: the smoke checks HEAD only"

  step "pi's socket path fits"
  local limit dir longest
  limit=$(sed -n 's/^export const PI_ASK_SOCKET_PATH_MAX = \([0-9]*\);$/\1/p' "$REPO/shared/pi-ask-bridge.ts")
  dir=$(sed -n 's/^export const PI_ASK_BRIDGE_DIRECTORY = "\(.*\)";$/\1/p' "$REPO/shared/pi-ask-bridge.ts")
  [[ -n "$limit" && -n "$dir" ]] || fail "cannot read the socket limit from shared/pi-ask-bridge.ts"
  longest="$ROOT/pi/$dir/$(cat /proc/sys/kernel/pid_max).sock"
  (( ${#longest} <= limit )) || fail "the pi socket path would be ${#longest} bytes, over $limit"

  step "install the integration into a fresh pi profile"
  (cd "$REPO" && "${ENV[@]}" bun scripts/install-pi-integration.ts) | redact >&2
  [[ -f "$ROOT/pi/extensions/herdr-web-ui.js" ]] || fail "no herdr-web-ui.js in the profile"
  cat >"$ROOT/pi/models.json" <<EOF
{"providers":{"$PROVIDER":{"baseUrl":"http://127.0.0.1:9/v1","api":"openai-completions","apiKey":"e01-dummy",
  "models":[{"id":"${FIRST#*/}","name":"Smoke Alpha","reasoning":true},{"id":"${SECOND#*/}","name":"Smoke Beta","reasoning":true}]}}}
EOF

  step "start a scratch hc"
  hc_ server start >/dev/null || fail "hc server start"
  CLEANUPS+=(stop_hc)
  mapfile -t CORE_PIDS < <(hc_ server status --json | jq -r '[.pid] + [.holders[]? | if type == "object" then .pid else . end] | .[] | numbers')
  (( ${#CORE_PIDS[@]} > 0 )) || fail "no scratch hc pid"
  grep -qzF "HC_SOCKET=$ROOT/hc/run/hc.sock" "/proc/${CORE_PIDS[0]}/environ" || fail "the hc that answered is not the scratch one"

  step "run interactive pi in it, scoped to both models"
  ADDRESS=$(hc_ run --bg --json --no-parent --name e01pi --cwd "$ROOT/proj" -- \
    pi --offline --no-mcp --no-skills --no-context-files --no-prompt-templates \
    --models "$FIRST,$SECOND" --model "$FIRST" --thinking "$INITIAL_LEVEL" | jq -r '.address')
  [[ -n "$ADDRESS" && "$ADDRESS" != null ]] || fail "hc run gave no address"
  PI_PID=""
  pi_up() { PI_PID=$(hc_ get "$ADDRESS" --json | jq -r 'select(.state == "live" and .foreground.name == "pi") | .foreground.pid'); [[ -n "$PI_PID" ]]; }
  until_ok "live pi in $ADDRESS" pi_up
  grep -qzxF "PI_CODING_AGENT_DIR=$ROOT/pi" "/proc/$PI_PID/environ" || fail "pi does not run on the scratch profile"
  local socket="$ROOT/pi/$dir/$PI_PID.sock"
  bridge_up() { [[ -S "$socket" ]]; }
  until_ok "pi bridge socket" bridge_up
  (( ${#socket} <= limit )) || fail "the pi socket path is ${#socket} bytes, over $limit"
  expect_footer "$FIRST" "$INITIAL_LEVEL"

  step "start the test Ovis server"
  local port
  port=$(python3 -c 'import socket,sys; s=socket.socket(); s.bind((sys.argv[1], 0)); print(s.getsockname()[1])' "$TAILNET_IP")
  [[ $port != 7317 ]] || fail "the free port came out as 7317"
  TOKEN=$(openssl rand -hex 24)
  (umask 077 && printf 'authorization: Bearer %s\n' "$TOKEN" >"$ROOT/log/auth" && printf '%s' "$TOKEN" >"$ROOT/log/token")
  BASE_URL="http://$TAILNET_IP:$port"
  # the token reaches Ovis through its environment, read from a private file by the shell's builtin, never as an
  # argument: env's and every process's command line are readable by every user of this PC
  (cd "$REPO" && exec "${ENV[@]}" OVIS_RUNTIME=herdr-core "OVIS_HC_BIN=$HC" "OVIS_STATE_DIR=$ROOT/ovis" \
    "HOST=$TAILNET_IP" "PORT=$port" bash -c 'OVIS_TOKEN=$(<"$1") exec bun server/index.ts' ovis "$ROOT/log/token") \
    >"$ROOT/log/ovis.log" 2>&1 &
  OVIS_PID=$!
  CLEANUPS+=(stop_ovis)
  ovis_up() {
    kill -0 "$OVIS_PID" 2>/dev/null || fail "the Ovis server exited"
    [[ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 2 "$BASE_URL/api/health")" == 200 ]]
  }
  until_ok "Ovis /api/health" ovis_up

  step "GET /api/pane/model"
  pane_model_up() { get_model; [[ $CODE == 200 ]]; }
  until_ok "200 from GET /api/pane/model" pane_model_up
  expect_json "GET" ".via == \"pi\" and ([.models[].id] == [\"$FIRST\", \"$SECOND\"])"
  expect_json "GET" "[.efforts[].id] == $EXPECTED_LEVELS"
  expect_json "GET" ".current == {\"model\": \"$FIRST\", \"effort\": \"$INITIAL_LEVEL\"}"
  log "GET 200: models $(jq -c '[.models[].id]' <<<"$BODY"), efforts $(jq -c '[.efforts[].id]' <<<"$BODY"), current $(jq -c .current <<<"$BODY")"

  step "POST a model change to $SECOND"
  api POST /api/pane/model "{\"pane_id\":\"$ADDRESS\",\"model\":\"$SECOND\"}"
  [[ $CODE == 200 ]] || fail "POST model: HTTP $CODE $BODY"
  expect_json "POST model" ".applied == true and .current.model == \"$SECOND\""
  log "POST model 200: applied, current $(jq -c .current <<<"$BODY")"
  get_model
  [[ $CODE == 200 ]] || fail "GET after the model change: HTTP $CODE"
  expect_json "GET after the model change" ".current.model == \"$SECOND\" and ([.efforts[].id] == $EXPECTED_LEVELS)"
  local level
  level=$(jq -r .current.effort <<<"$BODY")
  log "GET after it: current $(jq -c .current <<<"$BODY")"
  expect_footer "$SECOND" "$level"

  step "POST an effort change on $SECOND"
  local target=high
  [[ $level == "$target" ]] && target=medium
  api POST /api/pane/model "{\"pane_id\":\"$ADDRESS\",\"effort\":\"$target\"}"
  [[ $CODE == 200 ]] || fail "POST effort: HTTP $CODE $BODY"
  expect_json "POST effort" ".applied == true and .current == {\"model\": \"$SECOND\", \"effort\": \"$target\"}"
  log "POST effort 200: applied, current $(jq -c .current <<<"$BODY")"
  get_model
  [[ $CODE == 200 ]] || fail "GET after the effort change: HTTP $CODE"
  expect_json "GET after the effort change" ".current == {\"model\": \"$SECOND\", \"effort\": \"$target\"}"
  log "GET after it: current $(jq -c .current <<<"$BODY")"
  expect_footer "$SECOND" "$target"

  printf 'smoke: pi %s, hc %s, Ovis at %s\n' "$(pi --version 2>/dev/null)" "$("$HC" --version | awk '{print $2}')" "$(git -C "$REPO" rev-parse HEAD)"
  printf 'GET: models [%s, %s], efforts %s, current %s/%s\n' "$FIRST" "$SECOND" "$EXPECTED_LEVELS" "$FIRST" "$INITIAL_LEVEL"
  printf 'POST model %s: 200 applied; GET and pi footer show %s/%s\n' "$SECOND" "$SECOND" "$level"
  printf 'POST effort %s: 200 applied; GET and pi footer show %s/%s\n' "$target" "$SECOND" "$target"
}

MODE=${1:-}
case "$MODE" in
  upstream|smoke) trap cleanup EXIT; trap 'exit 130' INT; trap 'exit 143' TERM; "$MODE" ;;
  *) echo "usage: $0 upstream|smoke" >&2; exit 2 ;;
esac
