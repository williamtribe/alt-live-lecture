# Mac 설치 명령어

아래 명령어 하나만 터미널에 붙여넣으면 됩니다.

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/williamtribe/alt-live-lecture/main/install-with-oco.sh)"
```

설치 후 새 터미널을 열고 확인합니다.

```bash
alt-lecture status
oco --version
```

영어 강의 녹음 예시:

```bash
alt-lecture start -c ie331 -n 260407 -l en
```

한국어 강의 녹음 예시:

```bash
alt-lecture start -c ie331 -n 260407 -l ko
```

종료는 `Ctrl+C`입니다.
