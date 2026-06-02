#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN_DIR="${HOME}/.local/bin"
MODEL_DIR="${HOME}/.local/share/whisper-cpp/models"
MODEL_FILE="${MODEL_DIR}/ggml-large-v3-turbo.bin"
MODEL_URL="https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo.bin"

say() {
  printf '\n==> %s\n' "$1" >&2
}

has_cmd() {
  command -v "$1" >/dev/null 2>&1
}

ensure_path_hint() {
  case ":${PATH}:" in
    *":${BIN_DIR}:"*) ;;
    *)
      printf '\n%s\n' "Add this to your shell profile if alt-lecture is not found:"
      printf '%s\n' "export PATH=\"${BIN_DIR}:\$PATH\""
      ;;
  esac
}

install_macos_deps() {
  if ! has_cmd brew; then
    printf '%s\n' "Homebrew is required on macOS. Install it first:"
    printf '%s\n' '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"'
    exit 1
  fi

  local packages=()
  has_cmd node || packages+=(node)
  has_cmd npm || packages+=(node)
  has_cmd whisper-stream || packages+=(whisper-cpp)
  has_cmd whisper-cli || packages+=(whisper-cpp)
  has_cmd sox || packages+=(sox)
  has_cmd ffmpeg || packages+=(ffmpeg)

  if [ "${#packages[@]}" -gt 0 ]; then
    say "Installing dependencies with Homebrew"
    brew install "${packages[@]}"
  fi
}

install_linux_deps_hint() {
  if ! has_cmd node || ! has_cmd npm; then
    printf '%s\n' "Node.js/npm is required. Install Node.js 18+ and run this script again."
    exit 1
  fi

  if ! has_cmd whisper-stream || ! has_cmd whisper-cli; then
    printf '%s\n' "whisper.cpp is required, but this script only auto-installs it on macOS."
    printf '%s\n' "Install whisper.cpp so whisper-stream and whisper-cli are on PATH, then run this script again."
    exit 1
  fi
}

download_model() {
  if [ -f "${MODEL_FILE}" ]; then
    say "Whisper model already exists"
    return
  fi

  say "Downloading Whisper model"
  mkdir -p "${MODEL_DIR}"
  curl -fL --progress-bar "${MODEL_URL}" -o "${MODEL_FILE}.tmp"
  mv "${MODEL_FILE}.tmp" "${MODEL_FILE}"
}

install_cli() {
  say "Installing alt-lecture"
  cd "${ROOT_DIR}"
  npm install
  npm run build

  mkdir -p "${BIN_DIR}"
  chmod +x "${ROOT_DIR}/dist/cli.js"
  ln -sfn "${ROOT_DIR}/dist/cli.js" "${BIN_DIR}/alt-lecture"
}

main() {
  say "Checking dependencies"
  case "$(uname -s)" in
    Darwin) install_macos_deps ;;
    Linux) install_linux_deps_hint ;;
    *)
      printf '%s\n' "Unsupported OS: $(uname -s)"
      exit 1
      ;;
  esac

  download_model
  install_cli
  ensure_path_hint

  say "Done"
  "${BIN_DIR}/alt-lecture" status || true
}

main "$@"
