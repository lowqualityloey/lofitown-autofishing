#!/usr/bin/env bash
# validate-release-manifest.sh - validate a consumer release-status manifest
# and every current-status owner block that projects it.
#
# Issue #897: README.md, docs/STATE.md, and the active release note
# (docs/releases/<version>.md or v<version>.md) must be registered in
# status_owners when they exist; CHECKLIST/docs-index/PROMPTKIT.md only when
# present and status-projecting. Registered owners are also checked for
# stale visible Current release:/Shipped:/Status: lines outside the managed
# block (plain or bold/italic labels). Visible lines are only enforced once
# the manifest status is published; a candidate/approved/tagged manifest
# projects an in-flight version while owners still name the last published
# release. Historical notes and docs/STATE-ARCHIVE.md are never scanned.
#
# Issue #898: schema_version "2" adds release-evidence groups without
# changing schema_version "1" behavior. A v1 manifest keeps the original
# fixed key set and is never rewritten; v2 adds optional `waivers`,
# `approval_recorded_at`, `source_published_at`, and `mirror_published_at`.
#   - waivers: structured WAIVED gates (never converted to passed), each with
#     gate/status=waived/reason/approved_by/approved_at/defer_to/evidence_ref;
#     defer_to must be strictly greater than version, and waiver approved_at
#     must not be later than manifest approved_at once the release is approved.
#   - approval_recorded_at: when approved_at == tagged_at, v2 requires this
#     field to equal approved_at, so the same recorded event is explicit and a
#     backfilled approved_at cannot masquerade as an observed approval time.
#   - source_published_at / mirror_published_at: per-surface publication
#     instants. mirror_url is defined as a downstream replica of source_url:
#     when both are recorded, mirror_published_at must be at or after
#     source_published_at, and both must be at or after tagged_at and
#     approved_at. published_at remains the completion instant and must equal
#     the latest declared surface timestamp when surfaces are present.
# The validators stay strictly read-only: recording an approval or publishing
# a surface remains a human action. A dedicated approval-recording write
# helper is deferred to a follow-up issue; this validator never writes.
#
# Usage:
#   bash scripts/validate-release-manifest.sh [--root PATH] [--manifest PATH]
#   bash scripts/validate-release-manifest.sh [--root PATH] --print-block
#
# Exit codes:
#   0  manifest and every status owner agree
#   1  manifest field or status-owner mismatch
#   2  usage, input, unreadable file, or JSON parse error
#
# Read-only: this script never writes a file.
set -u

export LC_ALL=C

ROOT_ARG="."
MANIFEST_ARG=""
PRINT_BLOCK=0

usage() {
  cat <<'EOF'
Usage: validate-release-manifest.sh [--root PATH] [--manifest PATH] [--print-block]

  --root PATH       Project root (default: current directory).
  --manifest PATH   Manifest path relative to --root. When omitted, exactly
                    one docs/releases/*.json file must exist.
  --print-block     Validate the manifest fields only, then print the canonical
                    RELEASE-STATUS block. Status-owner files are not read.
  --help            Show this help.

Exit codes: 0 valid, 1 manifest/owner mismatch, 2 usage/input/parse error.
EOF
}

while (( $# > 0 )); do
  case "$1" in
    --root)
      if (( $# < 2 )); then
        printf 'ERROR: --root requires a value\n' >&2
        exit 2
      fi
      ROOT_ARG="$2"
      shift 2
      ;;
    --manifest)
      if (( $# < 2 )); then
        printf 'ERROR: --manifest requires a value\n' >&2
        exit 2
      fi
      MANIFEST_ARG="$2"
      shift 2
      ;;
    --print-block)
      PRINT_BLOCK=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      printf 'ERROR: unknown argument: %s\n' "$1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

if [[ ! -d "$ROOT_ARG" ]]; then
  printf 'ERROR: root is not a directory: %s\n' "$ROOT_ARG" >&2
  exit 2
fi

ROOT="$(cd "$ROOT_ARG" 2>/dev/null && pwd -P)" || {
  printf 'ERROR: cannot resolve root: %s\n' "$ROOT_ARG" >&2
  exit 2
}
ROOT="${ROOT%/}"
if [[ -z "$ROOT" ]]; then
  ROOT="/"
fi

if [[ -n "$MANIFEST_ARG" ]]; then
  case "$MANIFEST_ARG" in
    /*|*\\*|*..*|*'|'*)
      printf 'ERROR: --manifest must be a relative path without .., backslash, or pipe: %s\n' "$MANIFEST_ARG" >&2
      exit 2
      ;;
  esac
  MANIFEST_REL="${MANIFEST_ARG#./}"
  case "$MANIFEST_REL" in
    *.json) ;;
    *)
      printf 'ERROR: manifest path must end in .json: %s\n' "$MANIFEST_REL" >&2
      exit 2
      ;;
  esac
  MANIFEST_PATH="$ROOT/$MANIFEST_REL"
else
  shopt -s nullglob
  manifest_files=("$ROOT"/docs/releases/*.json)
  shopt -u nullglob
  if (( ${#manifest_files[@]} == 0 )); then
    printf 'ERROR: no docs/releases/*.json manifest found; pass --manifest or create one\n' >&2
    exit 2
  fi
  if (( ${#manifest_files[@]} > 1 )); then
    printf 'ERROR: multiple docs/releases/*.json manifests found; pass --manifest\n' >&2
    printf '  candidate: %s\n' "${manifest_files[@]}" >&2
    exit 2
  fi
  MANIFEST_PATH="${manifest_files[0]}"
  MANIFEST_REL="${MANIFEST_PATH#"$ROOT"/}"
fi

manifest_dir="$(dirname "$MANIFEST_PATH")"
if [[ -d "$manifest_dir" ]]; then
  resolved_manifest_dir="$(cd "$manifest_dir" 2>/dev/null && pwd -P)" || {
    printf 'ERROR: cannot resolve manifest parent: %s\n' "$MANIFEST_REL" >&2
    exit 2
  }
  case "$ROOT" in
    /) ;;
    *)
      case "$resolved_manifest_dir" in
        "$ROOT"|"$ROOT"/*) ;;
        *)
          printf 'ERROR: manifest parent resolves outside the project root: %s\n' "$MANIFEST_REL" >&2
          exit 2
          ;;
      esac
      ;;
  esac
fi

if [[ -L "$MANIFEST_PATH" ]]; then
  printf 'ERROR: manifest must not be a symlink: %s\n' "$MANIFEST_REL" >&2
  exit 2
fi
if [[ ! -f "$MANIFEST_PATH" || ! -r "$MANIFEST_PATH" ]]; then
  printf 'ERROR: manifest is missing or unreadable: %s\n' "$MANIFEST_REL" >&2
  exit 2
fi

MANIFEST_BYTES="$(wc -c < "$MANIFEST_PATH" | tr -d '[:space:]')"
if [[ ! "$MANIFEST_BYTES" =~ ^[0-9]+$ ]] || (( MANIFEST_BYTES > 1048576 )); then
  printf 'ERROR: manifest is empty or larger than 1 MiB: %s\n' "$MANIFEST_REL" >&2
  exit 2
fi

JSON_TEXT="$(cat "$MANIFEST_PATH")" || {
  printf 'ERROR: cannot read manifest: %s\n' "$MANIFEST_REL" >&2
  exit 2
}
if [[ -z "$JSON_TEXT" ]]; then
  printf 'ERROR: manifest is empty: %s\n' "$MANIFEST_REL" >&2
  exit 2
fi

P_S="$JSON_TEXT"
P_N=${#P_S}
P_I=0
PARSE_ERROR=""
JSON_STR=""
JSON_STR_ESCAPED=0
JSON_TYPE=""

MV_schema_version=""
MT_schema_version=""
MV_repository=""
MT_repository=""
MV_version=""
MT_version=""
MV_tag=""
MT_tag=""
MV_commit_sha=""
MT_commit_sha=""
MV_status=""
MT_status=""
MV_created_at=""
MT_created_at=""
MV_approved_at=""
MT_approved_at=""
MV_tagged_at=""
MT_tagged_at=""
MV_published_at=""
MT_published_at=""
MV_approval_ref=""
MT_approval_ref=""
MV_ci_run_url=""
MT_ci_run_url=""
MV_asset_path=""
MT_asset_path=""
MV_asset_size_bytes=""
MT_asset_size_bytes=""
MV_asset_sha256=""
MT_asset_sha256=""
MV_source_url=""
MT_source_url=""
MV_mirror_url=""
MT_mirror_url=""
MV_status_owners=""
MT_status_owners=""
MV_approval_recorded_at=""
MT_approval_recorded_at=""
MV_source_published_at=""
MT_source_published_at=""
MV_mirror_published_at=""
MT_mirror_published_at=""
MV_waivers=""
MT_waivers=""

FIELD_TYPE=""
FIELD_VALUE=""

lookup_manifest_field() {
  case "$1" in
    schema_version) FIELD_TYPE="$MT_schema_version"; FIELD_VALUE="$MV_schema_version" ;;
    repository) FIELD_TYPE="$MT_repository"; FIELD_VALUE="$MV_repository" ;;
    version) FIELD_TYPE="$MT_version"; FIELD_VALUE="$MV_version" ;;
    tag) FIELD_TYPE="$MT_tag"; FIELD_VALUE="$MV_tag" ;;
    commit_sha) FIELD_TYPE="$MT_commit_sha"; FIELD_VALUE="$MV_commit_sha" ;;
    status) FIELD_TYPE="$MT_status"; FIELD_VALUE="$MV_status" ;;
    created_at) FIELD_TYPE="$MT_created_at"; FIELD_VALUE="$MV_created_at" ;;
    approved_at) FIELD_TYPE="$MT_approved_at"; FIELD_VALUE="$MV_approved_at" ;;
    tagged_at) FIELD_TYPE="$MT_tagged_at"; FIELD_VALUE="$MV_tagged_at" ;;
    published_at) FIELD_TYPE="$MT_published_at"; FIELD_VALUE="$MV_published_at" ;;
    approval_ref) FIELD_TYPE="$MT_approval_ref"; FIELD_VALUE="$MV_approval_ref" ;;
    ci_run_url) FIELD_TYPE="$MT_ci_run_url"; FIELD_VALUE="$MV_ci_run_url" ;;
    asset_path) FIELD_TYPE="$MT_asset_path"; FIELD_VALUE="$MV_asset_path" ;;
    asset_size_bytes) FIELD_TYPE="$MT_asset_size_bytes"; FIELD_VALUE="$MV_asset_size_bytes" ;;
    asset_sha256) FIELD_TYPE="$MT_asset_sha256"; FIELD_VALUE="$MV_asset_sha256" ;;
    source_url) FIELD_TYPE="$MT_source_url"; FIELD_VALUE="$MV_source_url" ;;
    mirror_url) FIELD_TYPE="$MT_mirror_url"; FIELD_VALUE="$MV_mirror_url" ;;
    status_owners) FIELD_TYPE="$MT_status_owners"; FIELD_VALUE="$MV_status_owners" ;;
    approval_recorded_at) FIELD_TYPE="$MT_approval_recorded_at"; FIELD_VALUE="$MV_approval_recorded_at" ;;
    source_published_at) FIELD_TYPE="$MT_source_published_at"; FIELD_VALUE="$MV_source_published_at" ;;
    mirror_published_at) FIELD_TYPE="$MT_mirror_published_at"; FIELD_VALUE="$MV_mirror_published_at" ;;
    waivers) FIELD_TYPE="$MT_waivers"; FIELD_VALUE="$MV_waivers" ;;
    *) FIELD_TYPE=""; FIELD_VALUE="" ;;
  esac
}

set_manifest_field() {
  case "$1" in
    schema_version) MT_schema_version="$2"; MV_schema_version="$3" ;;
    repository) MT_repository="$2"; MV_repository="$3" ;;
    version) MT_version="$2"; MV_version="$3" ;;
    tag) MT_tag="$2"; MV_tag="$3" ;;
    commit_sha) MT_commit_sha="$2"; MV_commit_sha="$3" ;;
    status) MT_status="$2"; MV_status="$3" ;;
    created_at) MT_created_at="$2"; MV_created_at="$3" ;;
    approved_at) MT_approved_at="$2"; MV_approved_at="$3" ;;
    tagged_at) MT_tagged_at="$2"; MV_tagged_at="$3" ;;
    published_at) MT_published_at="$2"; MV_published_at="$3" ;;
    approval_ref) MT_approval_ref="$2"; MV_approval_ref="$3" ;;
    ci_run_url) MT_ci_run_url="$2"; MV_ci_run_url="$3" ;;
    asset_path) MT_asset_path="$2"; MV_asset_path="$3" ;;
    asset_size_bytes) MT_asset_size_bytes="$2"; MV_asset_size_bytes="$3" ;;
    asset_sha256) MT_asset_sha256="$2"; MV_asset_sha256="$3" ;;
    source_url) MT_source_url="$2"; MV_source_url="$3" ;;
    mirror_url) MT_mirror_url="$2"; MV_mirror_url="$3" ;;
    status_owners) MT_status_owners="$2"; MV_status_owners="$3" ;;
    approval_recorded_at) MT_approval_recorded_at="$2"; MV_approval_recorded_at="$3" ;;
    source_published_at) MT_source_published_at="$2"; MV_source_published_at="$3" ;;
    mirror_published_at) MT_mirror_published_at="$2"; MV_mirror_published_at="$3" ;;
    waivers) MT_waivers="$2"; MV_waivers="$3" ;;
  esac
}

MANIFEST_KEYS=()

json_fail() {
  PARSE_ERROR="$1"
  return 1
}

json_skip_ws() {
  local c
  while (( P_I < P_N )); do
    c="${P_S:P_I:1}"
    case "$c" in
      ' '|$'\t'|$'\n'|$'\r')
        P_I=$((P_I + 1))
        ;;
      *)
        return 0
        ;;
    esac
  done
  return 0
}

json_parse_string() {
  local c esc hex code oct
  JSON_STR=""
  JSON_STR_ESCAPED=0
  if [[ "${P_S:P_I:1}" != '"' ]]; then
    json_fail "expected a JSON string"
    return 1
  fi
  P_I=$((P_I + 1))
  while (( P_I < P_N )); do
    c="${P_S:P_I:1}"
    if [[ "$c" == '"' ]]; then
      P_I=$((P_I + 1))
      return 0
    fi
    if [[ "$c" == '\\' ]]; then
      JSON_STR_ESCAPED=1
      P_I=$((P_I + 1))
      if (( P_I >= P_N )); then
        json_fail "unterminated string escape"
        return 1
      fi
      esc="${P_S:P_I:1}"
      P_I=$((P_I + 1))
      case "$esc" in
        '"'|'\\'|'/')
          JSON_STR+="$esc"
          ;;
        b)
          JSON_STR+=$'\b'
          ;;
        f)
          JSON_STR+=$'\f'
          ;;
        n)
          JSON_STR+=$'\n'
          ;;
        r)
          JSON_STR+=$'\r'
          ;;
        t)
          JSON_STR+=$'\t'
          ;;
        u)
          if (( P_I + 4 > P_N )); then
            json_fail "truncated unicode escape"
            return 1
          fi
          hex="${P_S:P_I:4}"
          if [[ ! "$hex" =~ ^[0-9A-Fa-f]{4}$ ]]; then
            json_fail "invalid unicode escape"
            return 1
          fi
          P_I=$((P_I + 4))
          code=$((16#$hex))
          if (( code > 127 )); then
            json_fail "unicode escape above U+007F is not supported by the flat schema"
            return 1
          fi
          printf -v oct '%03o' "$code"
          printf -v c '%b' "\\0$oct"
          JSON_STR+="$c"
          ;;
        *)
          json_fail "invalid string escape"
          return 1
          ;;
      esac
      continue
    fi
    case "$c" in
      $'\n'|$'\r'|$'\t')
        json_fail "literal control character in string"
        return 1
        ;;
    esac
    JSON_STR+="$c"
    P_I=$((P_I + 1))
  done
  json_fail "unterminated string"
  return 1
}

json_parse_number() {
  local c
  JSON_TYPE="number"
  JSON_STR=""
  if [[ "${P_S:P_I:1}" == '-' ]]; then
    json_fail "negative numbers are not supported by the flat schema"
    return 1
  fi
  if [[ "${P_S:P_I:1}" == '0' && "${P_S:$((P_I + 1)):1}" =~ [0-9] ]]; then
    json_fail "leading zeros are not valid JSON numbers"
    return 1
  fi
  while (( P_I < P_N )); do
    c="${P_S:P_I:1}"
    case "$c" in
      [0-9])
        JSON_STR+="$c"
        P_I=$((P_I + 1))
        ;;
      .|e|E)
        json_fail "only non-negative integer numbers are supported by the flat schema"
        return 1
        ;;
      *)
        break
        ;;
    esac
  done
  if [[ -z "$JSON_STR" ]]; then
    json_fail "expected a JSON number"
    return 1
  fi
  return 0
}

json_parse_array() {
  local first=1 c item acc=""
  JSON_TYPE="array"
  JSON_STR=""
  P_I=$((P_I + 1))
  json_skip_ws
  if [[ "${P_S:P_I:1}" == ']' ]]; then
    P_I=$((P_I + 1))
    return 0
  fi
  while (( P_I < P_N )); do
    json_skip_ws
    if ! json_parse_string; then
      return 1
    fi
    item="$JSON_STR"
    case "$item" in
      *$'\n'*|*'|'*)
        json_fail "array values may not contain a newline or pipe"
        return 1
        ;;
    esac
    if (( first == 1 )); then
      acc="$item"
      first=0
    else
      acc+=$'\n'"$item"
    fi
    json_skip_ws
    c="${P_S:P_I:1}"
    if [[ "$c" == ',' ]]; then
      P_I=$((P_I + 1))
      continue
    fi
    if [[ "$c" == ']' ]]; then
      P_I=$((P_I + 1))
      JSON_STR="$acc"
      return 0
    fi
    json_fail "expected , or ] in array"
    return 1
  done
  json_fail "unterminated array"
  return 1
}

# Issue #898: structured waivers need nested objects. The flat schema parser
# stays unchanged for every legacy key; only the `waivers` key takes this
# bounded path. Records are serialized with a unit separator (0x1f), which is
# rejected inside waiver strings, so the top-level flat model keeps working.
JSON_WAIVER=""
# JSON keys are case-sensitive. A case variant is still parsed with the waiver
# shape so it is rejected later as an unknown top-level key (exit 1) rather
# than surfacing as a structural parse error (exit 2).
is_waivers_key() {
  [[ "$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]')" == "waivers" ]]
}
json_parse_waiver_object() {
  local key value c seen="|" w_gate="" w_status="" w_reason="" w_approved_by="" w_approved_at="" w_defer_to="" w_evidence_ref=""
  json_skip_ws
  if [[ "${P_S:P_I:1}" != '{' ]]; then
    json_fail "each waivers entry must be a JSON object"
    return 1
  fi
  P_I=$((P_I + 1))
  json_skip_ws
  if [[ "${P_S:P_I:1}" == '}' ]]; then
    # An empty entry reaches the per-field diagnostics (exit 1) with an
    # all-empty record, so both twins report the same gate+field errors.
    P_I=$((P_I + 1))
    JSON_WAIVER=$'\x1f\x1f\x1f\x1f\x1f\x1f'
    return 0
  fi
  while (( P_I < P_N )); do
    json_skip_ws
    if ! json_parse_string; then
      return 1
    fi
    if (( JSON_STR_ESCAPED == 1 )); then
      json_fail "escaped waiver keys are not supported"
      return 1
    fi
    key="$JSON_STR"
    case "$key" in
      gate|status|reason|approved_by|approved_at|defer_to|evidence_ref) ;;
      *)
        json_fail "unknown waiver field: $key"
        return 1
        ;;
    esac
    case "$seen" in
      *"|$key|"*)
        json_fail "duplicate waiver field: $key"
        return 1
        ;;
    esac
    seen+="$key|"
    json_skip_ws
    if [[ "${P_S:P_I:1}" != ':' ]]; then
      json_fail "expected : after waiver field $key"
      return 1
    fi
    P_I=$((P_I + 1))
    json_skip_ws
    if [[ "${P_S:P_I:1}" != '"' ]]; then
      json_fail "waiver field $key must be a JSON string"
      return 1
    fi
    if ! json_parse_string; then
      return 1
    fi
    value="$JSON_STR"
    case "$value" in
      *$'\x1f'*|*$'\n'*|*$'\r'*|*$'\t'*)
        json_fail "waiver field $key must not contain control characters"
        return 1
        ;;
    esac
    case "$key" in
      gate) w_gate="$value" ;;
      status) w_status="$value" ;;
      reason) w_reason="$value" ;;
      approved_by) w_approved_by="$value" ;;
      approved_at) w_approved_at="$value" ;;
      defer_to) w_defer_to="$value" ;;
      evidence_ref) w_evidence_ref="$value" ;;
    esac
    json_skip_ws
    c="${P_S:P_I:1}"
    if [[ "$c" == ',' ]]; then
      P_I=$((P_I + 1))
      continue
    fi
    if [[ "$c" == '}' ]]; then
      P_I=$((P_I + 1))
      JSON_WAIVER="$w_gate"$'\x1f'"$w_status"$'\x1f'"$w_reason"$'\x1f'"$w_approved_by"$'\x1f'"$w_approved_at"$'\x1f'"$w_defer_to"$'\x1f'"$w_evidence_ref"
      return 0
    fi
    json_fail "expected , or } in waivers entry"
    return 1
  done
  json_fail "unterminated waivers entry"
  return 1
}

json_parse_waivers_array() {
  local first=1 c count=0 acc=""
  JSON_TYPE="waivers"
  JSON_STR=""
  P_I=$((P_I + 1))
  json_skip_ws
  if [[ "${P_S:P_I:1}" == ']' ]]; then
    P_I=$((P_I + 1))
    return 0
  fi
  while (( P_I < P_N )); do
    json_skip_ws
    count=$((count + 1))
    if (( count > 50 )); then
      json_fail "waivers may list at most 50 gates"
      return 1
    fi
    if ! json_parse_waiver_object; then
      return 1
    fi
    # JSON_STR is clobbered by the nested string parser, so accumulate the
    # serialized records in a dedicated local instead.
    if (( first == 1 )); then
      acc="$JSON_WAIVER"
      first=0
    else
      acc+=$'\n'"$JSON_WAIVER"
    fi
    json_skip_ws
    c="${P_S:P_I:1}"
    if [[ "$c" == ',' ]]; then
      P_I=$((P_I + 1))
      continue
    fi
    if [[ "$c" == ']' ]]; then
      P_I=$((P_I + 1))
      JSON_STR="$acc"
      return 0
    fi
    json_fail "expected , or ] in waivers array"
    return 1
  done
  json_fail "unterminated waivers array"
  return 1
}

json_parse_value() {
  local c
  json_skip_ws
  c="${P_S:P_I:1}"
  case "$c" in
    '"')
      JSON_TYPE="string"
      if ! json_parse_string; then
        return 1
      fi
      ;;
    '[')
      if ! json_parse_array; then
        return 1
      fi
      ;;
    [0-9])
      if ! json_parse_number; then
        return 1
      fi
      ;;
    *)
      json_fail "expected a string, integer, or string array"
      return 1
      ;;
  esac
  return 0
}

# Skip a JSON value whose shape the flat schema does not model (object,
# boolean, null, or a number the flat schema rejects). A wrong-typed
# `waivers` value is a schema error, not a parse error, so the parser skips
# it and lets the field diagnostic report it with exit 1 in both twins.
json_skip_any_value() {
  local c
  json_skip_ws
  c="${P_S:P_I:1}"
  case "$c" in
    '"')
      json_parse_string
      return $?
      ;;
    '[')
      P_I=$((P_I + 1))
      json_skip_ws
      if [[ "${P_S:P_I:1}" == ']' ]]; then
        P_I=$((P_I + 1))
        return 0
      fi
      while (( P_I < P_N )); do
        if ! json_skip_any_value; then
          return 1
        fi
        json_skip_ws
        c="${P_S:P_I:1}"
        if [[ "$c" == ',' ]]; then
          P_I=$((P_I + 1))
          continue
        fi
        if [[ "$c" == ']' ]]; then
          P_I=$((P_I + 1))
          return 0
        fi
        json_fail "expected , or ] while skipping a value"
        return 1
      done
      json_fail "unterminated array while skipping a value"
      return 1
      ;;
    '{')
      P_I=$((P_I + 1))
      json_skip_ws
      if [[ "${P_S:P_I:1}" == '}' ]]; then
        P_I=$((P_I + 1))
        return 0
      fi
      while (( P_I < P_N )); do
        json_skip_ws
        if ! json_parse_string; then
          return 1
        fi
        json_skip_ws
        if [[ "${P_S:P_I:1}" != ':' ]]; then
          json_fail "expected : while skipping an object"
          return 1
        fi
        P_I=$((P_I + 1))
        if ! json_skip_any_value; then
          return 1
        fi
        json_skip_ws
        c="${P_S:P_I:1}"
        if [[ "$c" == ',' ]]; then
          P_I=$((P_I + 1))
          continue
        fi
        if [[ "$c" == '}' ]]; then
          P_I=$((P_I + 1))
          return 0
        fi
        json_fail "expected , or } while skipping an object"
        return 1
      done
      json_fail "unterminated object while skipping a value"
      return 1
      ;;
    [0-9]|-)
      # Strict JSON number grammar: -?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?
      # so a malformed number stays a parse error (exit 2) in both twins.
      if [[ "$c" == '-' ]]; then
        P_I=$((P_I + 1))
        case "${P_S:P_I:1}" in
          [0-9]) ;;
          *) json_fail "invalid JSON number"; return 1 ;;
        esac
        c="${P_S:P_I:1}"
      fi
      if [[ "$c" == '0' ]]; then
        P_I=$((P_I + 1))
        case "${P_S:P_I:1}" in
          [0-9]) json_fail "leading zeros are not valid JSON numbers"; return 1 ;;
        esac
      else
        while [[ "${P_S:P_I:1}" =~ [0-9] ]]; do
          P_I=$((P_I + 1))
        done
      fi
      if [[ "${P_S:P_I:1}" == '.' ]]; then
        P_I=$((P_I + 1))
        case "${P_S:P_I:1}" in
          [0-9]) ;;
          *) json_fail "invalid JSON number fraction"; return 1 ;;
        esac
        while [[ "${P_S:P_I:1}" =~ [0-9] ]]; do
          P_I=$((P_I + 1))
        done
      fi
      c="${P_S:P_I:1}"
      if [[ "$c" == 'e' || "$c" == 'E' ]]; then
        P_I=$((P_I + 1))
        case "${P_S:P_I:1}" in
          +|-) P_I=$((P_I + 1)) ;;
        esac
        case "${P_S:P_I:1}" in
          [0-9]) ;;
          *) json_fail "invalid JSON number exponent"; return 1 ;;
        esac
        while [[ "${P_S:P_I:1}" =~ [0-9] ]]; do
          P_I=$((P_I + 1))
        done
      fi
      return 0
      ;;
    t|f|n)
      if [[ "${P_S:P_I:4}" == 'true' ]]; then
        P_I=$((P_I + 4))
        return 0
      fi
      if [[ "${P_S:P_I:5}" == 'false' ]]; then
        P_I=$((P_I + 5))
        return 0
      fi
      if [[ "${P_S:P_I:4}" == 'null' ]]; then
        P_I=$((P_I + 4))
        return 0
      fi
      json_fail "invalid JSON literal"
      return 1
      ;;
    *)
      json_fail "expected a JSON value"
      return 1
      ;;
  esac
}

json_parse_object() {
  local key type value c
  json_skip_ws
  if [[ "${P_S:P_I:1}" != '{' ]]; then
    json_fail "manifest root must be a JSON object"
    return 1
  fi
  P_I=$((P_I + 1))
  json_skip_ws
  if [[ "${P_S:P_I:1}" == '}' ]]; then
    P_I=$((P_I + 1))
    json_skip_ws
    if (( P_I != P_N )); then
      json_fail "trailing content after JSON object"
      return 1
    fi
    return 0
  fi
  while (( P_I < P_N )); do
    json_skip_ws
    if ! json_parse_string; then
      return 1
    fi
    if (( JSON_STR_ESCAPED == 1 )); then
      json_fail "escaped manifest keys are not supported"
      return 1
    fi
    key="$JSON_STR"
    if [[ "$key" == *'|'* ]]; then
      json_fail "manifest key may not contain a pipe"
      return 1
    fi
    json_skip_ws
    if [[ "${P_S:P_I:1}" != ':' ]]; then
      json_fail "expected : after manifest key"
      return 1
    fi
    P_I=$((P_I + 1))
    if is_waivers_key "$key"; then
      json_skip_ws
      if [[ "${P_S:P_I:1}" == '[' ]]; then
        if ! json_parse_waivers_array; then
          return 1
        fi
      else
        # Wrong-typed waivers is a schema error (exit 1), not a parse error
        # (exit 2): skip the value and let the field diagnostic report it.
        if ! json_skip_any_value; then
          return 1
        fi
        JSON_TYPE="other"
        JSON_STR=""
      fi
    else
      if ! json_parse_value; then
        return 1
      fi
    fi
    type="$JSON_TYPE"
    value="$JSON_STR"
    if (( ${#MANIFEST_KEYS[@]} > 0 )); then
      for existing in "${MANIFEST_KEYS[@]}"; do
        if [[ "$existing" == "$key" ]]; then
          json_fail "duplicate manifest key: $key"
          return 1
        fi
      done
    fi
    MANIFEST_KEYS+=("$key")
    set_manifest_field "$key" "$type" "$value"
    json_skip_ws
    c="${P_S:P_I:1}"
    if [[ "$c" == ',' ]]; then
      P_I=$((P_I + 1))
      continue
    fi
    if [[ "$c" == '}' ]]; then
      P_I=$((P_I + 1))
      json_skip_ws
      if (( P_I != P_N )); then
        json_fail "trailing content after JSON object"
        return 1
      fi
      return 0
    fi
    json_fail "expected , or } in object"
    return 1
  done
  json_fail "unterminated object"
  return 1
}

if ! json_parse_object; then
  printf 'MANIFEST_PARSE|%s|-|%s|correct the manifest JSON and re-run\n' "$MANIFEST_REL" "${PARSE_ERROR:-invalid JSON}"
  printf 'FAILED|MANIFEST=%s|STATUS=|OWNERS=0|ERRORS=1\n' "$MANIFEST_REL"
  exit 2
fi

REQUIRED_KEYS=(
  schema_version repository version tag commit_sha status
  created_at approved_at tagged_at published_at approval_ref ci_run_url
  asset_path asset_size_bytes asset_sha256 source_url mirror_url status_owners
)
ALLOWED_KEYS="|schema_version|repository|version|tag|commit_sha|status|created_at|approved_at|tagged_at|published_at|approval_ref|ci_run_url|asset_path|asset_size_bytes|asset_sha256|source_url|mirror_url|status_owners|"
SCHEMA_VERSION=""
if [[ "$MV_schema_version" == "2" ]]; then
  SCHEMA_VERSION="2"
  ALLOWED_KEYS+="approval_recorded_at|source_published_at|mirror_published_at|waivers|"
fi

DIAGS=()
DIAG_COUNT=0
add_diag() {
  DIAG_COUNT=$((DIAG_COUNT + 1))
  DIAGS+=("$1|$2|$3|$4|$5")
}

for key in "${REQUIRED_KEYS[@]}"; do
  lookup_manifest_field "$key"
  if [[ -z "$FIELD_TYPE" ]]; then
    add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$key" "missing required field" "add $key to the manifest"
  fi
done
if (( ${#MANIFEST_KEYS[@]} > 0 )); then
  for key in "${MANIFEST_KEYS[@]}"; do
    case "$ALLOWED_KEYS" in
      *"|$key|"*) ;;
      *) add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$key" "unknown field" "remove unknown fields; schema_version 1 has a fixed key set and schema_version 2 adds only approval_recorded_at, source_published_at, mirror_published_at, and waivers" ;;
    esac
  done
fi

for key in schema_version repository version tag commit_sha status created_at approved_at tagged_at published_at approval_ref ci_run_url asset_path asset_sha256 source_url mirror_url approval_recorded_at source_published_at mirror_published_at; do
  lookup_manifest_field "$key"
  if [[ -n "$FIELD_TYPE" && "$FIELD_TYPE" != "string" ]]; then
    add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$key" "must be a JSON string" "quote the value as a string"
  fi
done
if [[ -n "$MT_waivers" && "$MT_waivers" != "waivers" ]]; then
  add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "waivers" "must be a JSON array of waiver objects" "use [{ \"gate\": \"W1\", \"status\": \"waived\", ... }]"
fi
if [[ -n "$MT_asset_size_bytes" && "$MT_asset_size_bytes" != "number" ]]; then
  add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "asset_size_bytes" "must be a JSON integer" "use an unquoted non-negative integer"
fi
if [[ -n "$MT_status_owners" && "$MT_status_owners" != "array" ]]; then
  add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "status_owners" "must be a JSON array of strings" "use [\"README.md\", \"docs/STATE.md\"]"
fi

has_control_or_pipe() {
  local s="$1"
  [[ "$s" == *$'\n'* || "$s" == *$'\r'* || "$s" == *$'\t'* || "$s" == *'|'* ]]
}

for key in schema_version repository version tag commit_sha status created_at approved_at tagged_at published_at approval_ref ci_run_url asset_path asset_sha256 source_url mirror_url approval_recorded_at source_published_at mirror_published_at; do
  lookup_manifest_field "$key"
  if [[ -n "$FIELD_TYPE" && "$FIELD_TYPE" == "string" ]]; then
    if has_control_or_pipe "$FIELD_VALUE"; then
      add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$key" "must not contain a newline, tab, or pipe" "use a single-line value"
    fi
  fi
done

is_semver() {
  [[ "$1" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$ ]]
}

is_relative_markdown_path() {
  local p="$1" seg
  [[ -n "$p" ]] || return 1
  [[ "$p" != /* && "$p" != *\\* && "$p" != *'|'* && "$p" == *.md ]] || return 1
  local IFS='/'
  read -r -a segs <<< "$p"
  for seg in "${segs[@]}"; do
    [[ -n "$seg" && "$seg" != "." && "$seg" != ".." ]] || return 1
  done
  return 0
}

is_relative_asset_path() {
  local p="$1" seg
  [[ -n "$p" ]] || return 1
  [[ "$p" != /* && "$p" != */ && "$p" != *\\* && "$p" != *'|'* ]] || return 1
  local IFS='/'
  read -r -a segs <<< "$p"
  for seg in "${segs[@]}"; do
    [[ -n "$seg" && "$seg" != "." && "$seg" != ".." ]] || return 1
  done
  return 0
}

is_https_url() {
  [[ "$1" =~ ^https://[^[:space:]|]+$ ]]
}

# Issue #898: approval_ref and waiver evidence_ref must point at a human
# authorization record, not a bare word such as "owner". Accepted forms are
# an https URL, a #123 issue/PR reference, owner/repo#123, or a repository-
# relative .md path with an optional #anchor. Existence is not checked: the
# validator is offline and treats recorded evidence as a declaration.
is_evidence_ref() {
  local v="$1"
  [[ -n "$v" ]] || return 1
  [[ "$v" =~ ^https://[^[:space:]|]+$ ]] && return 0
  [[ "$v" =~ ^#[0-9]+$ ]] && return 0
  [[ "$v" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+#[0-9]+$ ]] && return 0
  [[ "$v" =~ ^[A-Za-z0-9_.-]+(/[A-Za-z0-9_.-]+)*\.md(#[A-Za-z0-9_.:-]+)?$ ]] && return 0
  return 1
}

# SemVer precedence comparison (build metadata ignored). Prints -1, 0, or 1
# for "$1" < "$2", equal, or greater.
semver_cmp() {
  local a="$1" b="$2" a_core b_core a_pre b_pre i max ai bi a1 a2 a3 b1 b2 b3 _rest
  a_core="${a%%-*}"; a_core="${a_core%%+*}"
  b_core="${b%%-*}"; b_core="${b_core%%+*}"
  a_pre=""; b_pre=""
  case "$a" in *-*) a_pre="${a#*-}"; a_pre="${a_pre%%+*}" ;; esac
  case "$b" in *-*) b_pre="${b#*-}"; b_pre="${b_pre%%+*}" ;; esac
  IFS='.' read -r a1 a2 a3 _rest <<< "$a_core"
  IFS='.' read -r b1 b2 b3 _rest <<< "$b_core"
  for i in 1 2 3; do
    case "$i" in
      1) ai=$((10#${a1:-0})); bi=$((10#${b1:-0})) ;;
      2) ai=$((10#${a2:-0})); bi=$((10#${b2:-0})) ;;
      3) ai=$((10#${a3:-0})); bi=$((10#${b3:-0})) ;;
    esac
    if (( ai < bi )); then printf '%s' -1; return 0; fi
    if (( ai > bi )); then printf '%s' 1; return 0; fi
  done
  if [[ -z "$a_pre" && -z "$b_pre" ]]; then printf '%s' 0; return 0; fi
  if [[ -z "$a_pre" ]]; then printf '%s' 1; return 0; fi
  if [[ -z "$b_pre" ]]; then printf '%s' -1; return 0; fi
  if [[ "$a_pre" == "$b_pre" ]]; then printf '%s' 0; return 0; fi
  max=0
  for ai in $(printf '%s' "$a_pre" | tr '.' ' '); do max=$((max + 1)); done
  local bcount=0
  for bi in $(printf '%s' "$b_pre" | tr '.' ' '); do bcount=$((bcount + 1)); done
  (( bcount > max )) && max=$bcount
  i=1
  while (( i <= max )); do
    ai="$(printf '%s' "$a_pre" | cut -d. -f"$i")"
    bi="$(printf '%s' "$b_pre" | cut -d. -f"$i")"
    if [[ -z "$ai" ]]; then printf '%s' -1; return 0; fi
    if [[ -z "$bi" ]]; then printf '%s' 1; return 0; fi
    if [[ "$ai" =~ ^[0-9]+$ && "$bi" =~ ^[0-9]+$ ]]; then
      ai=$((10#$ai)); bi=$((10#$bi))
      if (( ai < bi )); then printf '%s' -1; return 0; fi
      if (( ai > bi )); then printf '%s' 1; return 0; fi
    elif [[ "$ai" =~ ^[0-9]+$ ]]; then
      printf '%s' -1; return 0
    elif [[ "$bi" =~ ^[0-9]+$ ]]; then
      printf '%s' 1; return 0
    elif [[ "$ai" < "$bi" ]]; then
      printf '%s' -1; return 0
    elif [[ "$ai" > "$bi" ]]; then
      printf '%s' 1; return 0
    fi
    i=$((i + 1))
  done
  printf '%s' 0
}

is_waiver_gate() {
  [[ "$1" =~ ^[A-Za-z0-9_.:-]{1,64}$ ]]
}

is_utc_timestamp() {
  local ts="$1" y mo d h mi s dim
  [[ "$ts" =~ ^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})Z$ ]] || return 1
  y=$((10#${BASH_REMATCH[1]}))
  mo=$((10#${BASH_REMATCH[2]}))
  d=$((10#${BASH_REMATCH[3]}))
  h=$((10#${BASH_REMATCH[4]}))
  mi=$((10#${BASH_REMATCH[5]}))
  s=$((10#${BASH_REMATCH[6]}))
  (( y >= 1970 && y <= 9999 && mo >= 1 && mo <= 12 && h <= 23 && mi <= 59 && s <= 59 )) || return 1
  case "$mo" in
    1|3|5|7|8|10|12) dim=31 ;;
    4|6|9|11) dim=30 ;;
    2)
      if (( (y % 4 == 0 && y % 100 != 0) || y % 400 == 0 )); then
        dim=29
      else
        dim=28
      fi
      ;;
    *) return 1 ;;
  esac
  (( d >= 1 && d <= dim ))
}

if [[ -n "$MT_schema_version" && "$MT_schema_version" == "string" ]]; then
  case "$MV_schema_version" in
    1|2) ;;
    *) add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "schema_version" "must be 1 or 2" "keep historical manifests at \"1\"; use \"2\" only for waivers or split publication timestamps" ;;
  esac
fi
if [[ -n "$MT_repository" && "$MT_repository" == "string" ]]; then
  [[ "$MV_repository" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "repository" "must be owner/name" "use the GitHub owner/name pair"
fi
VERSION_VALUE="$MV_version"
if [[ -n "$MT_version" && "$MT_version" == "string" ]]; then
  is_semver "$VERSION_VALUE" || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "version" "must be a semantic version" "use MAJOR.MINOR.PATCH with optional prerelease/build"
fi
manifest_base="$(basename "$MANIFEST_REL")"
manifest_stem="${manifest_base%.json}"
if [[ -n "$MT_version" && "$MT_version" == "string" && -n "$VERSION_VALUE" && "$manifest_stem" != "$VERSION_VALUE" ]]; then
  add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "version" "manifest filename stem '$manifest_stem' must equal version '$VERSION_VALUE'" "rename the manifest to docs/releases/$VERSION_VALUE.json or update version"
fi
COMMIT_VALUE="$MV_commit_sha"
if [[ -n "$MT_commit_sha" && "$MT_commit_sha" == "string" ]]; then
  [[ "$COMMIT_VALUE" =~ ^[0-9a-f]{40}([0-9a-f]{24})?$ ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "commit_sha" "must be a lowercase 40- or 64-character SHA" "record the full commit SHA"
fi
STATUS_VALUE="$MV_status"
STATUS_VALID=0
if [[ -n "$MT_status" && "$MT_status" == "string" ]]; then
  case "$STATUS_VALUE" in
    candidate|approved|tagged|published) STATUS_VALID=1 ;;
    *) add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "status" "must be candidate, approved, tagged, or published" "use one lifecycle status" ;;
  esac
fi
TAG_VALUE="$MV_tag"
if [[ -n "$MT_tag" && "$MT_tag" == "string" && -n "$TAG_VALUE" ]]; then
  [[ "$TAG_VALUE" == "v$VERSION_VALUE" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "tag" "must equal v followed by version" "set tag to v plus the version"
fi

for key in created_at approved_at tagged_at published_at approval_recorded_at source_published_at mirror_published_at; do
  lookup_manifest_field "$key"
  if [[ -n "$FIELD_TYPE" && "$FIELD_TYPE" == "string" && -n "$FIELD_VALUE" ]]; then
    is_utc_timestamp "$FIELD_VALUE" || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$key" "must be a real UTC timestamp YYYY-MM-DDTHH:MM:SSZ" "use an exact UTC timestamp"
  fi
done

for key in ci_run_url source_url mirror_url; do
  lookup_manifest_field "$key"
  if [[ -n "$FIELD_TYPE" && "$FIELD_TYPE" == "string" && -n "$FIELD_VALUE" ]]; then
    is_https_url "$FIELD_VALUE" || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$key" "must be an https URL" "record an https URL"
  fi
done

ASSET_PATH_VALUE="$MV_asset_path"
if [[ -n "$MT_asset_path" && "$MT_asset_path" == "string" && -n "$ASSET_PATH_VALUE" ]]; then
  is_relative_asset_path "$ASSET_PATH_VALUE" || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "asset_path" "must be a relative path without .., backslash, or pipe" "record a repository-relative asset path"
fi
ASSET_SIZE_VALUE="$MV_asset_size_bytes"
if [[ -n "$MT_asset_size_bytes" && "$MT_asset_size_bytes" == "number" ]]; then
  if [[ ! "$ASSET_SIZE_VALUE" =~ ^[0-9]+$ ]] || (( ${#ASSET_SIZE_VALUE} > 15 )); then
    add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "asset_size_bytes" "must be a non-negative integer of at most 15 digits" "record the asset size in bytes"
  fi
fi
ASSET_SHA_VALUE="$MV_asset_sha256"
if [[ -n "$MT_asset_sha256" && "$MT_asset_sha256" == "string" && -n "$ASSET_SHA_VALUE" ]]; then
  [[ "$ASSET_SHA_VALUE" =~ ^[0-9a-f]{64}$ ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "asset_sha256" "must be a lowercase SHA-256" "record the full SHA-256"
fi

OWNER_COUNT=0
OWNERS=()
seen_owners="|"
if [[ -n "$MT_status_owners" && "$MT_status_owners" == "array" ]]; then
  if [[ -z "$MV_status_owners" ]]; then
    add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "status_owners" "must name at least one Markdown owner" "add every file that projects current release status"
  else
    while IFS= read -r owner; do
      OWNERS+=("$owner")
    done <<< "$MV_status_owners"
    OWNER_COUNT=${#OWNERS[@]}
    if (( OWNER_COUNT > 0 )); then
      for owner in "${OWNERS[@]}"; do
        if ! is_relative_markdown_path "$owner"; then
          add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "status_owners" "invalid Markdown path: $owner" "use a root-relative .md path without .. or pipe"
        fi
        case "$seen_owners" in
          *"|$owner|"*) add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "status_owners" "duplicate owner path: $owner" "list each status owner once" ;;
          *) seen_owners+="$owner|" ;;
        esac
      done
    fi
  fi
fi

if (( STATUS_VALID == 1 )); then
  CREATED="$MV_created_at"
  APPROVED="$MV_approved_at"
  TAGGED="$MV_tagged_at"
  PUBLISHED="$MV_published_at"
  APPROVAL_REF="$MV_approval_ref"
  CI_RUN="$MV_ci_run_url"
  SOURCE_URL="$MV_source_url"
  MIRROR_URL="$MV_mirror_url"

  if [[ -n "$CREATED" ]] && is_utc_timestamp "$CREATED"; then
    :
  else
    add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "created_at" "required for every lifecycle status" "record when the candidate was created"
  fi

  case "$STATUS_VALUE" in
    candidate)
      [[ -z "$APPROVED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "approved_at" "must be empty at candidate" "clear approved_at until approval"
      [[ -z "$TAGGED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "tagged_at" "must be empty at candidate" "clear tagged_at until tagging"
      [[ -z "$PUBLISHED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "published_at" "must be empty at candidate" "clear published_at until publication"
      [[ -z "$APPROVAL_REF" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "approval_ref" "must be empty at candidate" "clear approval_ref until approval"
      [[ -z "$CI_RUN" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "ci_run_url" "must be empty at candidate" "clear ci_run_url until tagging"
      [[ -z "$SOURCE_URL" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "source_url" "must be empty at candidate" "clear source_url until tagging"
      [[ -z "$MIRROR_URL" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "mirror_url" "must be empty at candidate" "clear mirror_url until publication"
      [[ -z "$ASSET_PATH_VALUE" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "asset_path" "must be empty before publication" "clear asset_path until publication"
      [[ "$ASSET_SIZE_VALUE" == "0" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "asset_size_bytes" "must be 0 before publication" "set asset_size_bytes to 0"
      [[ -z "$ASSET_SHA_VALUE" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "asset_sha256" "must be empty before publication" "clear asset_sha256 until publication"
      ;;
    approved)
      [[ -n "$APPROVED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "approved_at" "required at approved" "record the approval timestamp"
      [[ -n "$APPROVAL_REF" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "approval_ref" "required at approved" "record the human approval reference"
      [[ -z "$TAGGED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "tagged_at" "must be empty at approved" "clear tagged_at until tagging"
      [[ -z "$PUBLISHED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "published_at" "must be empty at approved" "clear published_at until publication"
      [[ -z "$CI_RUN" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "ci_run_url" "must be empty at approved" "clear ci_run_url until tagging"
      [[ -z "$SOURCE_URL" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "source_url" "must be empty at approved" "clear source_url until tagging"
      [[ -z "$MIRROR_URL" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "mirror_url" "must be empty at approved" "clear mirror_url until publication"
      [[ -z "$ASSET_PATH_VALUE" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "asset_path" "must be empty before publication" "clear asset_path until publication"
      [[ "$ASSET_SIZE_VALUE" == "0" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "asset_size_bytes" "must be 0 before publication" "set asset_size_bytes to 0"
      [[ -z "$ASSET_SHA_VALUE" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "asset_sha256" "must be empty before publication" "clear asset_sha256 until publication"
      ;;
    tagged)
      [[ -n "$APPROVED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "approved_at" "required at tagged" "record the approval timestamp"
      [[ -n "$TAGGED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "tagged_at" "required at tagged" "record the tag timestamp"
      [[ -n "$APPROVAL_REF" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "approval_ref" "required at tagged" "record the human approval reference"
      [[ -n "$TAG_VALUE" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "tag" "required at tagged" "set tag to v plus the version"
      [[ -n "$CI_RUN" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "ci_run_url" "required at tagged" "record the CI run URL"
      [[ -n "$SOURCE_URL" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "source_url" "required at tagged" "record the tag source URL"
      [[ -z "$PUBLISHED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "published_at" "must be empty at tagged" "clear published_at until publication"
      [[ -z "$ASSET_PATH_VALUE" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "asset_path" "must be empty before publication" "clear asset_path until publication"
      [[ "$ASSET_SIZE_VALUE" == "0" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "asset_size_bytes" "must be 0 before publication" "set asset_size_bytes to 0"
      [[ -z "$ASSET_SHA_VALUE" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "asset_sha256" "must be empty before publication" "clear asset_sha256 until publication"
      ;;
    published)
      [[ -n "$APPROVED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "approved_at" "required at published" "record the approval timestamp"
      [[ -n "$TAGGED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "tagged_at" "required at published" "record the tag timestamp"
      [[ -n "$PUBLISHED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "published_at" "required at published" "record the publication timestamp"
      [[ -n "$APPROVAL_REF" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "approval_ref" "required at published" "record the human approval reference"
      [[ -n "$TAG_VALUE" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "tag" "required at published" "set tag to v plus the version"
      [[ -n "$CI_RUN" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "ci_run_url" "required at published" "record the CI run URL"
      [[ -n "$SOURCE_URL" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "source_url" "required at published" "record the source URL"
      [[ -n "$ASSET_PATH_VALUE" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "asset_path" "required at published" "record the asset path"
      if [[ "$ASSET_SIZE_VALUE" =~ ^[0-9]+$ ]] && (( 10#$ASSET_SIZE_VALUE > 0 )); then
        :
      else
        add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "asset_size_bytes" "must be greater than 0 at published" "record the published asset size"
      fi
      [[ -n "$ASSET_SHA_VALUE" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "asset_sha256" "required at published" "record the asset SHA-256"
      ;;
  esac

  if [[ -n "$CREATED" && -n "$APPROVED" ]] && is_utc_timestamp "$CREATED" && is_utc_timestamp "$APPROVED"; then
    [[ ! "$APPROVED" < "$CREATED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "approved_at" "must not precede created_at" "correct the lifecycle timestamps"
  fi
  if [[ -n "$APPROVED" && -n "$TAGGED" ]] && is_utc_timestamp "$APPROVED" && is_utc_timestamp "$TAGGED"; then
    [[ ! "$TAGGED" < "$APPROVED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "tagged_at" "must not precede approved_at" "correct the lifecycle timestamps"
  fi
  if [[ -n "$TAGGED" && -n "$PUBLISHED" ]] && is_utc_timestamp "$TAGGED" && is_utc_timestamp "$PUBLISHED"; then
    [[ ! "$PUBLISHED" < "$TAGGED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "published_at" "must not precede tagged_at" "correct the lifecycle timestamps"
  fi
fi

# --- Issue #898: schema_version 2 release-evidence groups -------------------
# v1 keeps the original fixed key set and behavior; every rule below applies
# only when schema_version is exactly "2".
WAIVER_COUNT=0
WAIVER_GATES=""
WAIVER_DEFERS=""
if [[ "$SCHEMA_VERSION" == "2" && "$STATUS_VALID" == "1" ]]; then
  APPROVAL_RECORDED="$MV_approval_recorded_at"
  SOURCE_PUBLISHED="$MV_source_published_at"
  MIRROR_PUBLISHED="$MV_mirror_published_at"

  if [[ "$STATUS_VALUE" == "candidate" ]]; then
    [[ -z "$APPROVAL_RECORDED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "approval_recorded_at" "must be empty at candidate" "clear approval_recorded_at until approval"
    [[ -z "$SOURCE_PUBLISHED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "source_published_at" "must be empty at candidate" "clear source_published_at until publication"
    [[ -z "$MIRROR_PUBLISHED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "mirror_published_at" "must be empty at candidate" "clear mirror_published_at until publication"
    [[ -z "$MV_waivers" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "waivers" "must be empty at candidate" "record waivers only after the release is approved"
  fi
  if [[ "$STATUS_VALUE" == "approved" || "$STATUS_VALUE" == "tagged" ]]; then
    [[ -z "$SOURCE_PUBLISHED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "source_published_at" "must be empty before publication" "clear source_published_at until publication"
    [[ -z "$MIRROR_PUBLISHED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "mirror_published_at" "must be empty before publication" "clear mirror_published_at until publication"
  fi

  # Approval provenance: the reference must point at human authorization
  # evidence, not a bare "owner" label.
  if [[ -n "$MV_approval_ref" && "$MV_approval_ref" != "" ]]; then
    if ! is_evidence_ref "$MV_approval_ref"; then
      add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "approval_ref" "must reference human authorization evidence (https URL, #123, owner/repo#123, or a relative .md path)" "record the approval comment, decision record, or PR link, not a bare owner label"
    fi
  fi

  # approval_recorded_at: when the approval and the tag share one recorded
  # instant, the same-event claim must be explicit. A backfilled approved_at
  # cannot satisfy this because approval_recorded_at would not equal it.
  if [[ -n "$APPROVED" && -n "$TAGGED" && "$APPROVED" == "$TAGGED" ]]; then
    if [[ -z "$APPROVAL_RECORDED" ]]; then
      add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "approval_recorded_at" "required when approved_at equals tagged_at (same recorded approval event)" "record approval_recorded_at at approval time; a backfilled approved_at is not an observed approval time"
    elif [[ "$APPROVAL_RECORDED" != "$APPROVED" ]]; then
      add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "approval_recorded_at" "must equal approved_at when approved_at equals tagged_at" "record the approval and tag from the same event, or correct the approval timestamp"
    fi
  fi
  if [[ -n "$APPROVAL_RECORDED" && -n "$APPROVED" ]] && is_utc_timestamp "$APPROVAL_RECORDED" && is_utc_timestamp "$APPROVED"; then
    [[ ! "$APPROVAL_RECORDED" < "$APPROVED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "approval_recorded_at" "must not precede approved_at" "record the approval before or at the approval instant"
  fi

  # Publication surfaces. mirror_url is a downstream replica of source_url,
  # so a mirror timestamp may follow the source timestamp but never precede it.
  if [[ "$STATUS_VALUE" == "published" ]]; then
    if [[ -n "$MV_source_url" && -z "$SOURCE_PUBLISHED" ]]; then
      add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "source_published_at" "required at published when source_url is recorded" "record when the source surface went live"
    fi
    if [[ -n "$MV_mirror_url" && -z "$MIRROR_PUBLISHED" ]]; then
      add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "mirror_published_at" "required at published when mirror_url is recorded" "record when the mirror replica went live"
    fi
    if [[ -n "$SOURCE_PUBLISHED" && -n "$TAGGED" ]] && is_utc_timestamp "$SOURCE_PUBLISHED" && is_utc_timestamp "$TAGGED"; then
      [[ ! "$SOURCE_PUBLISHED" < "$TAGGED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "source_published_at" "must not precede tagged_at" "correct the publication timestamp"
    fi
    if [[ -n "$MIRROR_PUBLISHED" && -n "$TAGGED" ]] && is_utc_timestamp "$MIRROR_PUBLISHED" && is_utc_timestamp "$TAGGED"; then
      [[ ! "$MIRROR_PUBLISHED" < "$TAGGED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "mirror_published_at" "must not precede tagged_at" "correct the publication timestamp"
    fi
    if [[ -n "$SOURCE_PUBLISHED" && -n "$APPROVED" ]] && is_utc_timestamp "$SOURCE_PUBLISHED" && is_utc_timestamp "$APPROVED"; then
      [[ ! "$SOURCE_PUBLISHED" < "$APPROVED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "source_published_at" "must not precede approved_at (publication before approval)" "correct the publication or approval timestamp"
    fi
    if [[ -n "$MIRROR_PUBLISHED" && -n "$APPROVED" ]] && is_utc_timestamp "$MIRROR_PUBLISHED" && is_utc_timestamp "$APPROVED"; then
      [[ ! "$MIRROR_PUBLISHED" < "$APPROVED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "mirror_published_at" "must not precede approved_at (publication before approval)" "correct the publication or approval timestamp"
    fi
    if [[ -n "$SOURCE_PUBLISHED" && -n "$MIRROR_PUBLISHED" ]] && is_utc_timestamp "$SOURCE_PUBLISHED" && is_utc_timestamp "$MIRROR_PUBLISHED"; then
      [[ ! "$MIRROR_PUBLISHED" < "$SOURCE_PUBLISHED" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "mirror_published_at" "must not precede source_published_at (mirror_url is a downstream replica of source_url)" "record the mirror publication after the source publication"
    fi
    # published_at remains the publication completion instant: when explicit
    # surfaces are recorded it must equal the latest of them.
    HAS_SURFACE=0
    if [[ -n "$SOURCE_PUBLISHED" ]] && is_utc_timestamp "$SOURCE_PUBLISHED"; then HAS_SURFACE=1; fi
    if [[ -n "$MIRROR_PUBLISHED" ]] && is_utc_timestamp "$MIRROR_PUBLISHED"; then HAS_SURFACE=1; fi
    if [[ -n "$PUBLISHED" ]] && is_utc_timestamp "$PUBLISHED" && (( HAS_SURFACE == 1 )); then
      LATEST_SURFACE=""
      if [[ -n "$SOURCE_PUBLISHED" ]] && is_utc_timestamp "$SOURCE_PUBLISHED"; then LATEST_SURFACE="$SOURCE_PUBLISHED"; fi
      if [[ -n "$MIRROR_PUBLISHED" ]] && is_utc_timestamp "$MIRROR_PUBLISHED"; then
        if [[ -z "$LATEST_SURFACE" || "$MIRROR_PUBLISHED" > "$LATEST_SURFACE" ]]; then LATEST_SURFACE="$MIRROR_PUBLISHED"; fi
      fi
      if [[ -n "$LATEST_SURFACE" && "$PUBLISHED" != "$LATEST_SURFACE" ]]; then
        add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "published_at" "must equal the latest declared publication surface ($LATEST_SURFACE) when source/mirror timestamps are recorded" "set published_at to the completion instant of the published surfaces"
      fi
    fi
  fi

  # Structured waivers. Every field is required; status must be exactly
  # waived; gates are unique; defer_to must be a later semantic version;
  # waiver approved_at must not be later than manifest approved_at.
  SEEN_WAIVERS="|"
  if [[ -n "$MV_waivers" ]]; then
    WAIVER_INDEX=0
    while IFS= read -r waiver_rec; do
      [[ -z "$waiver_rec" ]] && continue
      WAIVER_INDEX=$((WAIVER_INDEX + 1))
      IFS=$'\x1f' read -r w_gate w_status w_reason w_approved_by w_approved_at w_defer_to w_evidence_ref <<< "$waiver_rec"
      local_gate_label="waivers[#${WAIVER_INDEX}]"
      if [[ -z "$w_gate" ]]; then
        add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$local_gate_label.gate" "waiver $WAIVER_INDEX is missing required field gate" "name the waived gate, for example W1"
      elif ! is_waiver_gate "$w_gate"; then
        add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "waivers[$w_gate].gate" "invalid gate name: $w_gate" "use letters, digits, dot, colon, underscore, or hyphen (max 64)"
      fi
      local_gate_label="waivers[${w_gate:-#$WAIVER_INDEX}]"
      if [[ -n "$w_gate" ]]; then
        case "$SEEN_WAIVERS" in
          *"|$w_gate|"*) add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$local_gate_label.gate" "duplicate waiver gate: $w_gate" "list each waived gate once" ;;
          *) SEEN_WAIVERS+="$w_gate|" ;;
        esac
      fi
      if [[ -z "$w_status" ]]; then
        add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$local_gate_label.status" "missing required field status" "set status to \"waived\""
      elif [[ "$w_status" != "waived" ]]; then
        add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$local_gate_label.status" "must be \"waived\", not \"$w_status\" (a waiver is not a passed gate)" "set status to \"waived\" or remove the gate from waivers"
      fi
      if [[ -z "$w_reason" ]]; then
        add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$local_gate_label.reason" "missing required field reason" "record why the gate was waived"
      fi
      if [[ -z "$w_approved_by" ]]; then
        add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$local_gate_label.approved_by" "missing required field approved_by" "record who approved the waiver"
      fi
      if [[ -z "$w_approved_at" ]]; then
        add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$local_gate_label.approved_at" "missing required field approved_at" "record the waiver approval timestamp"
      elif ! is_utc_timestamp "$w_approved_at"; then
        add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$local_gate_label.approved_at" "must be a real UTC timestamp YYYY-MM-DDTHH:MM:SSZ" "use an exact UTC timestamp"
      elif [[ -n "$MV_created_at" ]] && is_utc_timestamp "$MV_created_at" && [[ "$w_approved_at" < "$MV_created_at" ]]; then
        add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$local_gate_label.approved_at" "must not precede created_at" "correct the waiver approval timestamp"
      fi
      if [[ -n "$w_approved_at" ]] && is_utc_timestamp "$w_approved_at" && [[ -n "$MV_approved_at" ]] && is_utc_timestamp "$MV_approved_at" && [[ "$w_approved_at" > "$MV_approved_at" ]]; then
        add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$local_gate_label.approved_at" "must not be later than manifest approved_at $MV_approved_at (a waiver approved after release approval cannot pass as a release-time waiver)" "approve the waiver at or before release approval, or record it against a later release"
      fi
      if [[ -z "$w_defer_to" ]]; then
        add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$local_gate_label.defer_to" "missing required field defer_to" "name the later version that will verify the waived gate"
      elif ! is_semver "$w_defer_to"; then
        add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$local_gate_label.defer_to" "must be a semantic version" "use MAJOR.MINOR.PATCH for the defer target"
      elif [[ -n "$VERSION_VALUE" ]] && ! is_semver "$VERSION_VALUE"; then
        :
      elif [[ -n "$VERSION_VALUE" ]] && (( $(semver_cmp "$w_defer_to" "$VERSION_VALUE") <= 0 )); then
        add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$local_gate_label.defer_to" "must be greater than version $VERSION_VALUE (got $w_defer_to)" "defer the gate to a later release"
      fi
      if [[ -z "$w_evidence_ref" ]]; then
        add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$local_gate_label.evidence_ref" "missing required field evidence_ref" "record the waiver evidence location"
      elif ! is_evidence_ref "$w_evidence_ref"; then
        add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$local_gate_label.evidence_ref" "must reference waiver evidence (https URL, #123, owner/repo#123, or a relative .md path)" "record the decision record or comment that authorized the waiver"
      fi
      WAIVER_COUNT=$((WAIVER_COUNT + 1))
      WAIVER_GATES="${WAIVER_GATES:+$WAIVER_GATES,}${w_gate:-#$WAIVER_INDEX}"
      WAIVER_DEFERS="${WAIVER_DEFERS:+$WAIVER_DEFERS,}${w_defer_to:-unknown}"
    done <<< "$MV_waivers"
  fi
fi

if (( DIAG_COUNT > 0 )); then
  for diag in "${DIAGS[@]}"; do
    printf '%s\n' "$diag"
  done
  printf 'FAILED|MANIFEST=%s|STATUS=%s|OWNERS=%s|ERRORS=%s\n' "$MANIFEST_REL" "$STATUS_VALUE" "$OWNER_COUNT" "$DIAG_COUNT"
  exit 1
fi

if (( PRINT_BLOCK == 1 )); then
  printf '<!-- RELEASE-STATUS:START -->\n'
  printf 'version: %s\n' "$VERSION_VALUE"
  printf 'tag: %s\n' "$TAG_VALUE"
  printf 'commit: %s\n' "$COMMIT_VALUE"
  printf 'status: %s\n' "$STATUS_VALUE"
  printf 'asset_size_bytes: %s\n' "$ASSET_SIZE_VALUE"
  printf 'asset_sha256: %s\n' "$ASSET_SHA_VALUE"
  printf '<!-- RELEASE-STATUS:END -->\n'
  exit 0
fi

trim_space() {
  local s="$1"
  s="${s#"${s%%[![:space:]]*}"}"
  s="${s%"${s##*[![:space:]]}"}"
  printf '%s' "$s"
}

# --- Issue #897: visible current-status lines outside the managed block -----
# A fresh RELEASE-STATUS block must not hide a stale visible line. Only three
# bounded labels are checked (Current release: / Shipped: / Status:), matched
# with optional bold/italic label markers (**Status**:, **Status:**, __X__),
# after stripping leading Markdown markers (#, >, -, *). Historical mentions
# in non-owner files (older release notes, docs/STATE-ARCHIVE.md) are never
# scanned: only registered status_owners are read.
#
# Release-lifecycle semantics: visible lines are only checked when the
# manifest status is published. While the manifest is candidate, approved, or
# tagged, visible lines are not version-checked: owners typically still
# project the last published release until the new version ships, so an older
# version is not stale merely because a newer candidate exists, and
# not-published wording is expected. Once the manifest is published, every
# visible version token must equal the manifest version. The two signals are
# evaluated independently: a Status line naming the manifest version but
# claiming it is not yet published still fails a published manifest.
#
# Strip leading Markdown list/quote markers and one layer of bold/italic
# label markers so **Status**:, **Status:**, - **Shipped**:, and
# > __Current release__: all normalize to a plain Label: prefix.
normalize_status_label() {
  printf '%s' "$1" | sed -e 's/^[[:space:]#>*-]*//' -e 's/^\*\*//' -e 's/^__//' -e 's/^\*//' -e 's/^_//'
}

match_status_label() {
  [[ "$1" =~ ^(Current\ release|Shipped|Status)(\*\*|__|\*|_)?[[:space:]]*: ]]
}

audit_visible_status_lines() {
  local owner="$1" owner_path="$2"
  local expected_version="$VERSION_VALUE"
  local line t stripped versions tok lower
  local in_b=0
  [[ -n "$expected_version" ]] || return 0
  # Release-lifecycle gate: a candidate/approved/tagged manifest projects an
  # in-flight version while owners still name the last published release, so
  # visible lines are only enforced once the manifest is published.
  [[ "$STATUS_VALUE" == "published" ]] || return 0
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    t="$(trim_space "$line")"
    if [[ "$t" == '<!-- RELEASE-STATUS:START -->' ]]; then in_b=1; continue; fi
    if [[ "$t" == '<!-- RELEASE-STATUS:END -->' ]]; then in_b=0; continue; fi
    (( in_b == 1 )) && continue
    stripped="$(normalize_status_label "$t")"
    if ! match_status_label "$stripped"; then
      continue
    fi
    versions="$(printf '%s' "$stripped" | grep -oE '[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?' || true)"
    if [[ -n "$versions" ]]; then
      while IFS= read -r tok; do
        [[ -z "$tok" ]] && continue
        if [[ "$tok" != "$expected_version" ]]; then
          add_diag "OWNER_FIELD" "$owner" "visible-status" "stale visible status line: '$t' names $tok, manifest version is $expected_version" "update the visible Current release/Shipped/Status line to $expected_version"
          break
        fi
      done <<< "$versions"
    fi
    lower="$(printf '%s' "$stripped" | tr '[:upper:]' '[:lower:]')"
    case "$lower" in
      *'not yet published'*|*'not published'*|*'unpublished'*)
        add_diag "OWNER_FIELD" "$owner" "visible-status" "stale visible status line: '$t' claims unpublished, manifest status is published" "update the visible status line to the published release"
        ;;
    esac
  done < "$owner_path"
}

# --- Issue #897: mandatory core current-status surfaces ----------------------
# README.md, docs/STATE.md, and the active release note
# (docs/releases/<version>.md or docs/releases/v<version>.md) must be
# registered in status_owners when the file exists. CHECKLIST.md,
# docs/CHECKLIST.md, docs/README.md, docs/index.md, and PROMPTKIT.md are
# required only when present AND projecting status (carrying a
# RELEASE-STATUS block or a visible current-status line). Consumer-specific
# docs (e.g. AUTOFISH.md) are never hardcoded: list them in status_owners.
# Historical notes and docs/STATE-ARCHIVE.md are never mandatory.
owner_is_registered() {
  local want="$1"
  case "$seen_owners" in
    *"|$want|"*) return 0 ;;
    *) return 1 ;;
  esac
}

file_projects_status() {
  local rel="$1"
  local path="$ROOT/$rel" line t stripped
  [[ -f "$path" && ! -L "$path" && -r "$path" ]] || return 1
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    t="$(trim_space "$line")"
    case "$t" in
      *'RELEASE-STATUS:START'*) return 0 ;;
    esac
    stripped="$(normalize_status_label "$t")"
    if match_status_label "$stripped"; then return 0; fi
  done < "$path"
  return 1
}

check_mandatory_surfaces() {
  local ver="$VERSION_VALUE" cand
  local core_candidates=("README.md" "docs/STATE.md")
  if [[ -n "$ver" ]]; then
    core_candidates+=("docs/releases/$ver.md" "docs/releases/v$ver.md")
  fi
  for cand in "${core_candidates[@]}"; do
    if [[ -f "$ROOT/$cand" && ! -L "$ROOT/$cand" ]]; then
      if ! owner_is_registered "$cand"; then
        add_diag "OWNER_MISSING" "$cand" "-" "mandatory current-status surface exists but is not listed in status_owners" "add $cand to status_owners with a matching RELEASE-STATUS block"
      fi
    fi
  done
  local cond_candidates=("CHECKLIST.md" "docs/CHECKLIST.md" "docs/README.md" "docs/index.md" "PROMPTKIT.md")
  for cand in "${cond_candidates[@]}"; do
    if [[ -f "$ROOT/$cand" && ! -L "$ROOT/$cand" ]]; then
      if ! owner_is_registered "$cand"; then
        if file_projects_status "$cand"; then
          add_diag "OWNER_MISSING" "$cand" "-" "status-projecting surface exists but is not listed in status_owners" "add $cand to status_owners with a matching RELEASE-STATUS block"
        fi
      fi
    fi
  done
}

audit_owner() {
  local owner="$1" owner_path dir resolved_dir line t key value in_block blocks start_seen end_seen
  local blk_version="" blk_tag="" blk_commit="" blk_status="" blk_asset_size_bytes="" blk_asset_sha256=""
  local seen_version=0 seen_tag=0 seen_commit=0 seen_status=0 seen_asset_size_bytes=0 seen_asset_sha256=0
  local dup_field=0 seen_flag=0 found_val=""
  owner_path="$ROOT/$owner"
  dir="$(dirname "$owner")"

  if [[ -d "$ROOT/$dir" ]]; then
    resolved_dir="$(cd "$ROOT/$dir" 2>/dev/null && pwd -P)" || {
      add_diag "OWNER_FILE" "$owner" "-" "cannot resolve owner directory" "fix the directory or the manifest path"
      return
    }
    case "$ROOT" in
      /) ;;
      *)
        case "$resolved_dir" in
          "$ROOT"|"$ROOT"/*) ;;
          *)
            add_diag "OWNER_FILE" "$owner" "-" "owner resolves outside the project root" "use a path inside the repository"
            return
            ;;
        esac
        ;;
    esac
  fi

  if [[ -L "$owner_path" ]]; then
    add_diag "OWNER_FILE" "$owner" "-" "status owner must not be a symlink" "replace the symlink with a regular Markdown file"
    return
  fi
  if [[ ! -f "$owner_path" || ! -r "$owner_path" ]]; then
    add_diag "OWNER_FILE" "$owner" "-" "status owner is missing or unreadable" "create the file or remove it from status_owners"
    return
  fi

  in_block=0
  blocks=0
  start_seen=0
  end_seen=0
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    t="$(trim_space "$line")"
    if [[ "$t" == '<!-- RELEASE-STATUS:START -->' ]]; then
      if (( in_block == 1 )); then
        add_diag "OWNER_FILE" "$owner" "-" "nested RELEASE-STATUS:START marker" "keep exactly one closed block"
        continue
      fi
      in_block=1
      blocks=$((blocks + 1))
      start_seen=1
      continue
    fi
    if [[ "$t" == '<!-- RELEASE-STATUS:END -->' ]]; then
      if (( in_block == 0 )); then
        add_diag "OWNER_FILE" "$owner" "-" "RELEASE-STATUS:END without START" "keep exactly one closed block"
        end_seen=1
        continue
      fi
      in_block=0
      end_seen=1
      continue
    fi
    if (( in_block == 1 )); then
      if [[ -z "$t" ]]; then
        continue
      fi
      if [[ "$t" != *:* ]]; then
        add_diag "OWNER_FIELD" "$owner" "-" "malformed status line: $t" "use key: value"
        continue
      fi
      key="$(trim_space "${t%%:*}")"
      value="$(trim_space "${t#*:}")"
      dup_field=0
      case "$key" in
        version)
          if (( seen_version == 1 )); then dup_field=1; else seen_version=1; blk_version="$value"; fi
          ;;
        tag)
          if (( seen_tag == 1 )); then dup_field=1; else seen_tag=1; blk_tag="$value"; fi
          ;;
        commit)
          if (( seen_commit == 1 )); then dup_field=1; else seen_commit=1; blk_commit="$value"; fi
          ;;
        status)
          if (( seen_status == 1 )); then dup_field=1; else seen_status=1; blk_status="$value"; fi
          ;;
        asset_size_bytes)
          if (( seen_asset_size_bytes == 1 )); then dup_field=1; else seen_asset_size_bytes=1; blk_asset_size_bytes="$value"; fi
          ;;
        asset_sha256)
          if (( seen_asset_sha256 == 1 )); then dup_field=1; else seen_asset_sha256=1; blk_asset_sha256="$value"; fi
          ;;
        *)
          add_diag "OWNER_FIELD" "$owner" "$key" "unknown status field" "use only version, tag, commit, status, asset_size_bytes, asset_sha256"
          continue
          ;;
      esac
      if (( dup_field == 1 )); then
        add_diag "OWNER_FIELD" "$owner" "$key" "duplicate status field" "keep one line per field"
        continue
      fi
    fi
  done < "$owner_path"

  if (( in_block == 1 )); then
    add_diag "OWNER_FILE" "$owner" "-" "RELEASE-STATUS:START without END" "close the managed block"
    return
  fi
  if (( blocks == 0 )); then
    add_diag "OWNER_FILE" "$owner" "-" "missing RELEASE-STATUS block" "generate the block with --print-block and paste it into the file"
    return
  fi
  if (( blocks > 1 )); then
    add_diag "OWNER_FILE" "$owner" "-" "duplicate RELEASE-STATUS blocks" "keep exactly one managed block"
    return
  fi
  if (( start_seen == 0 || end_seen == 0 )); then
    add_diag "OWNER_FILE" "$owner" "-" "incomplete RELEASE-STATUS markers" "keep one START/END pair"
    return
  fi

  local expected_version="$VERSION_VALUE"
  local expected_tag="$TAG_VALUE"
  local expected_commit="$COMMIT_VALUE"
  local expected_status="$STATUS_VALUE"
  local expected_size="$ASSET_SIZE_VALUE"
  local expected_sha="$ASSET_SHA_VALUE"
  local expected
  for key in version tag commit status asset_size_bytes asset_sha256; do
    case "$key" in
      version) expected="$expected_version"; seen_flag="$seen_version"; found_val="$blk_version" ;;
      tag) expected="$expected_tag"; seen_flag="$seen_tag"; found_val="$blk_tag" ;;
      commit) expected="$expected_commit"; seen_flag="$seen_commit"; found_val="$blk_commit" ;;
      status) expected="$expected_status"; seen_flag="$seen_status"; found_val="$blk_status" ;;
      asset_size_bytes) expected="$expected_size"; seen_flag="$seen_asset_size_bytes"; found_val="$blk_asset_size_bytes" ;;
      asset_sha256) expected="$expected_sha"; seen_flag="$seen_asset_sha256"; found_val="$blk_asset_sha256" ;;
    esac
    if (( seen_flag == 0 )); then
      add_diag "OWNER_FIELD" "$owner" "$key" "missing status field" "add $key with the manifest value"
      continue
    fi
    if [[ "$found_val" != "$expected" ]]; then
      add_diag "OWNER_FIELD" "$owner" "$key" "stale value: expected '$expected', found '$found_val'" "regenerate the block with --print-block"
    fi
  done

  audit_visible_status_lines "$owner" "$owner_path"
}

file_has_release_status_start() {
  local path="$1" line t
  grep -Fq '<!-- RELEASE-STATUS:START -->' "$path" 2>/dev/null || return 1
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    t="$(trim_space "$line")"
    if [[ "$t" == '<!-- RELEASE-STATUS:START -->' ]]; then
      return 0
    fi
  done < "$path"
  return 1
}

scan_unregistered_owners() {
  local found_path found_dir resolved_dir rel_path
  local unreg_paths=()
  local i j n tmp

  while IFS= read -r -d '' found_path; do
    if [[ -L "$found_path" || ! -f "$found_path" || ! -r "$found_path" ]]; then
      continue
    fi
    found_dir="$(dirname "$found_path")"
    resolved_dir="$(cd "$found_dir" 2>/dev/null && pwd -P)" || continue
    case "$ROOT" in
      /) ;;
      *)
        case "$resolved_dir" in
          "$ROOT"|"$ROOT"/*) ;;
          *) continue ;;
        esac
        ;;
    esac
    if [[ "$ROOT" == "/" ]]; then
      rel_path="${found_path#/}"
    else
      rel_path="${found_path#"$ROOT"/}"
    fi
    case "$seen_owners" in
      *"|$rel_path|"*) continue ;;
    esac
    if file_has_release_status_start "$found_path"; then
      unreg_paths+=("$rel_path")
    fi
  done < <(find "$ROOT" \( ! -path "$ROOT" -type d \( -name .git -o -name node_modules -o -name .promptkit -o -name vendor -o -name dist -o -name build \) -prune \) -o \( -type f ! -type l -name '*.md' -print0 \) 2>/dev/null)

  n=${#unreg_paths[@]}
  if (( n > 1 )); then
    for (( i = 1; i < n; i++ )); do
      tmp="${unreg_paths[$i]}"
      j=$((i - 1))
      while (( j >= 0 )) && [[ "${unreg_paths[$j]}" > "$tmp" ]]; do
        unreg_paths[j + 1]="${unreg_paths[$j]}"
        j=$((j - 1))
      done
      unreg_paths[j + 1]="$tmp"
    done
  fi
  if (( n > 0 )); then
    for rel_path in "${unreg_paths[@]}"; do
      add_diag "OWNER_UNREGISTERED" "$rel_path" "-" "file contains RELEASE-STATUS:START block but is not listed in status_owners" "add $rel_path to status_owners or remove the managed block"
    done
  fi
}

check_mandatory_surfaces

if (( ${#OWNERS[@]} > 0 )); then
  for owner in "${OWNERS[@]}"; do
    audit_owner "$owner"
  done
fi
scan_unregistered_owners

if (( DIAG_COUNT > 0 )); then
  for diag in "${DIAGS[@]}"; do
    printf '%s\n' "$diag"
  done
  printf 'FAILED|MANIFEST=%s|STATUS=%s|OWNERS=%s|ERRORS=%s\n' "$MANIFEST_REL" "$STATUS_VALUE" "$OWNER_COUNT" "$DIAG_COUNT"
  exit 1
fi

if (( WAIVER_COUNT > 0 )); then
  printf 'VALID|MANIFEST=%s|STATUS=%s|OWNERS=%s|WAIVERS=%s|WAIVED_GATES=%s|DEFERRED_TO=%s\n' "$MANIFEST_REL" "$STATUS_VALUE" "$OWNER_COUNT" "$WAIVER_COUNT" "$WAIVER_GATES" "$WAIVER_DEFERS"
else
  printf 'VALID|MANIFEST=%s|STATUS=%s|OWNERS=%s\n' "$MANIFEST_REL" "$STATUS_VALUE" "$OWNER_COUNT"
fi
exit 0
