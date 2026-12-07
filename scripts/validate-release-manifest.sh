#!/usr/bin/env bash
# validate-release-manifest.sh - validate a consumer release-status manifest
# and every current-status owner block that projects it.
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
    if ! json_parse_value; then
      return 1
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
      *) add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$key" "unknown field" "remove unknown fields; schema_version 1 has a fixed key set" ;;
    esac
  done
fi

for key in schema_version repository version tag commit_sha status created_at approved_at tagged_at published_at approval_ref ci_run_url asset_path asset_sha256 source_url mirror_url; do
  lookup_manifest_field "$key"
  if [[ -n "$FIELD_TYPE" && "$FIELD_TYPE" != "string" ]]; then
    add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "$key" "must be a JSON string" "quote the value as a string"
  fi
done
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

for key in schema_version repository version tag commit_sha status created_at approved_at tagged_at published_at approval_ref ci_run_url asset_path asset_sha256 source_url mirror_url; do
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
  [[ "$MV_schema_version" == "1" ]] || add_diag "MANIFEST_FIELD" "$MANIFEST_REL" "schema_version" "must be 1" "set schema_version to \"1\""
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

for key in created_at approved_at tagged_at published_at; do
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

printf 'VALID|MANIFEST=%s|STATUS=%s|OWNERS=%s\n' "$MANIFEST_REL" "$STATUS_VALUE" "$OWNER_COUNT"
exit 0
