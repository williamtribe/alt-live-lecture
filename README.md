# alt-live-lecture

실시간 강의 음성을 녹음하고 Whisper로 텍스트 변환하는 CLI 도구입니다.

- CLI 명령어: `alt-lecture`
- 기본 저장 위치: `~/.local/share/alt-live-lecture/`
- 기본 모델: `ggml-large-v3-turbo.bin`
- 기본 언어: 한국어(`ko`)

## 한 번에 설치하기

아래 명령어는 `alt-lecture`와 OpenCodeOrchestra `oco-v2.1.6` CLI를 같이 설치합니다.

- Mac: `MAC_INSTALL.md`
- Windows: `WINDOWS_INSTALL.md`

Mac:

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/williamtribe/alt-live-lecture/main/install-with-oco.sh)"
```

Windows PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -NoProfile -Command "iwr -UseBasicParsing https://raw.githubusercontent.com/williamtribe/alt-live-lecture/main/install-windows.ps1 | iex"
```

설치 후 새 터미널을 열거나 아래 명령어를 실행합니다.

```bash
export PATH="$HOME/.local/bin:$PATH"
```

정상 설치 확인:

```bash
alt-lecture status
oco --version
```

## alt-lecture만 설치하기

```bash
git clone https://github.com/williamtribe/alt-live-lecture.git
cd alt-live-lecture
./install.sh
```

## 사용법

기본 형식:

```bash
alt-lecture start -c <코스ID> -n <강의이름> -l <언어>
```

예시:

```bash
# 한국어 강의
alt-lecture start -c ie331 -n 260407 -l ko

# 영어 강의
alt-lecture start -c ie331 -n 260407 -l en

# Zoom/YouTube 같은 시스템 오디오
alt-lecture start -c ie331 -n 260407 -l en -i system

# BlackHole 사용
alt-lecture start -c ie331 -n 260407 -l en -i blackhole
```

중요: 영어 강의는 반드시 `-l en`을 붙이세요. 기본값은 `ko`입니다.

녹음을 끝낼 때는 `Ctrl+C`를 누릅니다. 파일은 자동 저장됩니다.

## 자주 쓰는 명령어

| 하고 싶은 일 | 명령어 |
|---|---|
| 상태 확인 | `alt-lecture status` |
| 전체 코스 보기 | `alt-lecture courses` |
| 전체 강의 보기 | `alt-lecture lectures` |
| 특정 코스 강의 보기 | `alt-lecture lectures -c ie331` |
| 저장된 파일 보기 | `alt-lecture files` |
| 코스 추가 | `alt-lecture add-course -c ie331 --display-name "IE331" --description "IE331 lectures"` |

## 설치되는 것

macOS 기준으로 설치 스크립트는 아래 항목을 준비합니다.

- Node.js/npm
- `whisper-cpp` (`whisper-stream`, `whisper-cli`)
- SoX
- FFmpeg
- Whisper 모델 파일
- `~/.local/bin/alt-lecture` 실행 링크
- `install-with-oco.sh` 실행 시 OpenCodeOrchestra `oco-v2.1.6` CLI

BlackHole은 자동 설치하지 않습니다. 시스템 오디오 녹음이 필요하면 아래처럼 직접 설치하세요.

```bash
brew install --cask blackhole-2ch
```

## 저장 위치

```text
~/.local/share/alt-live-lecture/
├── courses.json
├── current.txt
└── transcripts/
    └── <course-id>/
        └── <date>-<lecture-name>.txt
```

## 문제 해결

### `alt-lecture: command not found`

`~/.local/bin`이 `PATH`에 없을 가능성이 큽니다.

```bash
export PATH="$HOME/.local/bin:$PATH"
```

### 영어가 한국어처럼 인식됨

언어 옵션을 빠뜨린 경우입니다.

```bash
alt-lecture start -c ie331 -n 260407 -l en
```

### 시스템 오디오가 녹음되지 않음

먼저 아래 명령어로 시도하세요.

```bash
alt-lecture start -c ie331 -n 260407 -l en -i system
```

그래도 안 되면 BlackHole을 설치하고 사용합니다.

```bash
brew install --cask blackhole-2ch
alt-lecture start -c ie331 -n 260407 -l en -i blackhole
```

## 개발자용

```bash
npm install
npm run build
npm run start:cli -- status
```

기존 문서:

- `QUICKSTART.md`
- `USAGE.md`
- `README-APP.md`
