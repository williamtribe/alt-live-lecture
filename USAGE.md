# 사용 방법

## 앱 실행

```bash
cd ~/projects/alt-live-lecture
npm run app
```

## 녹음하기

1. **앱이 열리면** 기본값 확인:
   - Course ID: `ie331`
   - Lecture Name: `4-2`
   - Language: `English`

2. **값을 바꾸려면** (입력 필드 이슈로 인해):
   - DevTools 열기: `Cmd + Option + I`
   - Console 탭에서 입력:
     ```javascript
     document.getElementById('courseId').value = 'cs101'
     document.getElementById('lectureName').value = 'week3'
     ```

3. **녹음 시작**: "Start Recording" 버튼 클릭
   - 상태: Ready → Recording...
   - 오른쪽에 실시간 전사 표시

4. **슬라이드 마킹**:
   - 슬라이드 바뀔 때: **Spacebar** 누르기
   - 또는 "Mark Slide" 버튼 클릭
   - 슬라이드 목록에 실시간 표시

5. **녹음 종료**: "Stop" 버튼 클릭
   - 자동으로 전사 정리됨

## 강의 후

### 전사 파일 확인
```bash
open ~/.local/share/alt-live-lecture/transcripts/ie331/
```

### 정리하기
```bash
python3 scripts/clean-transcript.py ~/.local/share/alt-live-lecture/transcripts/ie331/2026-03-25-4-2.txt
```

### 임베딩 생성 (RAG)
```bash
python3 scripts/embed-slides.py ~/.local/share/alt-live-lecture/transcripts/ie331/2026-03-25-4-2.txt
```

### 검색
```bash
python3 scripts/search-slides.py "simplex method"
```

## 팁

### 실시간 전사 보기
오른쪽 패널에서 2초마다 업데이트됨

### 슬라이드 마커 효율적으로
강의 중에는 Spacebar만 연타하고, 나중에 정리

### DevTools 활용
- `Cmd + Option + I`: DevTools 열기
- Console 탭: 로그 확인
- Elements 탭: UI 디버깅

## 문제 해결

### "녹음이 시작되지 않음"
터미널에서 로그 확인:
```
============================================================
START RECORDING HANDLER CALLED
```
이 메시지가 안 보이면 앱 재시작

### "입력 필드에 타이핑 안 됨"
DevTools Console에서 직접 값 설정:
```javascript
document.getElementById('lectureName').value = '원하는값'
```

### "슬라이드 마커 안 됨"
Spacebar가 브라우저 단축키랑 충돌할 수 있음
→ "Mark Slide" 버튼 사용
