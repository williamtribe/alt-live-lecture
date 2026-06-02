# 🚀 빠른 시작 가이드

## 1. 앱 실행하기

```bash
cd ~/projects/alt-live-lecture

# 개발 모드로 실행 (DevTools 열림)
npm run app:dev

# 또는 일반 실행
npm run app
```

## 2. 첫 강의 녹음하기

1. **앱이 열리면** 왼쪽 사이드바에서 "Record" 선택 (기본)

2. **강의 정보 입력**:
   - Course ID: `ie331`
   - Lecture Name: `4-2`
   - Language: `English`

3. **녹음 시작**: "Start Recording" 버튼 클릭

4. **슬라이드 마킹**:
   - 슬라이드가 바뀔 때마다 **Spacebar** 누르기
   - 또는 "Mark Slide" 버튼 클릭
   - 슬라이드 번호는 자동 증가

5. **실시간 전사 확인**:
   - 오른쪽 패널에서 실시간 전사 내용 확인
   - 2초마다 자동 업데이트

6. **녹음 종료**: "Stop" 버튼 클릭
   - 자동으로 전사 정리됨 (설정에서 변경 가능)

## 3. 강의 검색하기

1. 왼쪽 사이드바에서 **"Search"** 클릭

2. 검색창에 자연어로 입력:
   ```
   simplex method algorithm
   ```

3. **"Search"** 버튼 클릭

4. 관련 슬라이드 결과 확인

## 4. 강의 목록 보기

1. 왼쪽 사이드바에서 **"Lectures"** 클릭

2. 과목별로 그룹화된 강의 목록 확인

3. 강의 카드 클릭해서 상세보기

## 5. 설정

1. 왼쪽 사이드바에서 **"Settings"** 클릭

2. 설정 가능 옵션:
   - **OpenAI API Key**: 실시간 요약 기능용 (선택)
   - **Auto-clean**: 녹음 종료 후 자동 전사 정리
   - **Auto-embed**: 녹음 종료 후 자동 임베딩 생성

3. **"Save Settings"** 클릭

---

## 📱 UI 둘러보기

```
┌──────────────────────────────────────────────────┐
│  Alt Live Lecture                                │
├────────┬─────────────────────────────────────────┤
│        │  📝 Record Lecture                       │
│ Record │  ┌───────────┬────────────────────────┐ │
│ ●      │  │ Controls  │ Live Transcription     │ │
│        │  │           │                        │ │
│Lectures│  │ Course ID │ [실시간 내용 스트리밍]   │ │
│        │  │ Lecture # │                        │ │
│ Search │  │ Language  │ [2초마다 업데이트]      │ │
│        │  │           │                        │ │
│Settings│  │ [Start]   │                        │ │
│        │  │           │                        │ │
│        │  │ Slides:   │                        │ │
│  ●     │  │ Slide 1   │                        │ │
│  Ready │  │ Slide 2   │                        │ │
└────────┴─────────────┴────────────────────────┴─┘
```

---

## 🎯 워크플로우 예시

### 시나리오: IE331 강의 4-2 녹음

```bash
# 1. 앱 실행
npm run app

# 2. UI에서:
Course ID: ie331
Lecture: 4-2
Language: English
[Start Recording]

# 3. 강의 들으면서:
[슬라이드 1 시작]
[Spacebar] ← 마킹

[슬라이드 2로 넘어감]
[Spacebar] ← 마킹

[슬라이드 3...]
[Spacebar]

# 4. 강의 끝나면:
[Stop Recording]

✓ 전사 자동 정리
✓ 파일 저장: ~/.local/share/alt-live-lecture/transcripts/ie331/2026-03-24-4-2.txt
```

### 복습할 때:

```bash
# 1. Search 탭으로 이동
Query: "simplex algorithm optimization"
[Search]

# 2. 결과 확인:
✓ Slide 3 (similarity: 0.85)
✓ Slide 5 (similarity: 0.72)
✓ Slide 8 (similarity: 0.68)

# 3. OpenCode로 심화 분석:
opencode
"ie331 4-2 강의에서 simplex 관련 슬라이드 요약해줘"
```

---

## 💡 팁

### 빠른 슬라이드 마킹
강의 중에는 슬라이드 번호 입력할 시간이 없으니:
- **Spacebar** 연타로 빠르게 마킹
- 나중에 정리 가능

### 실시간 요약
OpenAI API 키 설정하면 실시간 요약 가능 (향후 업데이트)

### 백업
전사 파일은 여기에:
```
~/.local/share/alt-live-lecture/transcripts/
```

---

## 🐛 문제 해결

### "녹음이 시작되지 않음"
```bash
# CLI가 빌드되었는지 확인
npm run build

# 다시 시도
npm run app
```

### "Python 스크립트 오류"
```bash
# Python 패키지 설치
pip install -r scripts/requirements.txt
```

### "임베딩 생성 실패"
- 먼저 슬라이드 마커가 있어야 함
- 강의 녹음 중에 Spacebar로 마킹 필수

---

이제 앱 실행하고 녹음해보세요! 🎙️
```bash
npm run app
```
