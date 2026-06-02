#!/usr/bin/env bash
set -euo pipefail

ALT_LECTURE_REPO_URL="${ALT_LECTURE_REPO_URL:-https://github.com/AidenGeunGeun/alt-live-lecture.git}"
ALT_LECTURE_INSTALL_DIR="${ALT_LECTURE_INSTALL_DIR:-${HOME}/.local/share/alt-live-lecture-src}"
BIN_DIR="${HOME}/.local/bin"
OCO_TAG="oco-v2.1.6"
OCO_BASE_URL="https://github.com/AidenGeunGeun/OpencodeOrchestra/releases/download/${OCO_TAG}"

say() {
  printf '\n==> %s\n' "$1" >&2
}

has_cmd() {
  command -v "$1" >/dev/null 2>&1
}

current_dir_is_repo() {
  [ -f "package.json" ] && [ -f "src/cli.ts" ] && [ -f "install.sh" ]
}

prepare_alt_lecture_repo() {
  if current_dir_is_repo; then
    pwd
    return
  fi

  mkdir -p "$(dirname "${ALT_LECTURE_INSTALL_DIR}")"

  if [ -d "${ALT_LECTURE_INSTALL_DIR}/.git" ]; then
    say "Updating alt-live-lecture source"
    git -C "${ALT_LECTURE_INSTALL_DIR}" pull --ff-only >&2
  else
    say "Downloading alt-live-lecture source"
    rm -rf "${ALT_LECTURE_INSTALL_DIR}"
    git clone "${ALT_LECTURE_REPO_URL}" "${ALT_LECTURE_INSTALL_DIR}" >&2
  fi

  printf '%s\n' "${ALT_LECTURE_INSTALL_DIR}"
}

select_oco_asset() {
  local os arch
  os="$(uname -s)"
  arch="$(uname -m)"

  case "${os}-${arch}" in
    Darwin-arm64) printf '%s\n' "oco-darwin-arm64.tar.gz" ;;
    Darwin-x86_64) printf '%s\n' "oco-darwin-x64.tar.gz" ;;
    Linux-aarch64|Linux-arm64) printf '%s\n' "oco-linux-arm64.tar.gz" ;;
    Linux-x86_64) printf '%s\n' "oco-linux-x64.tar.gz" ;;
    *)
      printf '%s\n' "Unsupported OS/arch for OCO CLI: ${os}-${arch}" >&2
      exit 1
      ;;
  esac
}

install_oco() {
  local asset url tmp extract_dir candidate
  asset="$(select_oco_asset)"
  url="${OCO_BASE_URL}/${asset}"
  tmp="$(mktemp -d)"
  extract_dir="${tmp}/extract"

  say "Installing OpenCodeOrchestra ${OCO_TAG}"
  mkdir -p "${extract_dir}" "${BIN_DIR}"
  curl -fL --progress-bar "${url}" -o "${tmp}/${asset}"
  tar -xzf "${tmp}/${asset}" -C "${extract_dir}"

  candidate="$(find "${extract_dir}" -type f \( -name oco -o -name opencodeorchestra -o -name OpenCodeOrchestra \) -perm -111 | head -n 1 || true)"
  if [ -z "${candidate}" ]; then
    candidate="$(find "${extract_dir}" -type f -perm -111 | head -n 1 || true)"
  fi

  if [ -z "${candidate}" ]; then
    printf '%s\n' "Could not find an executable in ${asset}."
    exit 1
  fi

  cp "${candidate}" "${BIN_DIR}/oco"
  chmod +x "${BIN_DIR}/oco"
  rm -rf "${tmp}"
}

main() {
  if ! has_cmd curl; then
    printf '%s\n' "curl is required."
    exit 1
  fi
  if ! has_cmd git; then
    printf '%s\n' "git is required. Install git and run this script again."
    exit 1
  fi

  local repo_dir
  repo_dir="$(prepare_alt_lecture_repo)"

  say "Installing alt-lecture"
  "${repo_dir}/install.sh"

  install_oco

  say "All done"
  printf '%s\n' "Installed: ${BIN_DIR}/alt-lecture"
  printf '%s\n' "Installed: ${BIN_DIR}/oco"
  printf '%s\n' "If commands are not found, run: export PATH=\"${BIN_DIR}:\$PATH\""
  "${BIN_DIR}/oco" --version || true
}

main "$@"
