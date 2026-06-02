# Windows 설치 명령어

PowerShell을 열고 아래 명령어 하나만 붙여넣으면 됩니다.

```powershell
powershell -ExecutionPolicy Bypass -NoProfile -Command "iwr -UseBasicParsing https://raw.githubusercontent.com/williamtribe/alt-live-lecture/main/install-windows.ps1 | iex"
```

설치 후 새 PowerShell을 열고 확인합니다.

```powershell
alt-lecture status
oco --version
```

영어 강의 녹음 예시:

```powershell
alt-lecture start -c ie331 -n 260407 -l en
```

한국어 강의 녹음 예시:

```powershell
alt-lecture start -c ie331 -n 260407 -l ko
```

종료는 `Ctrl+C`입니다.
