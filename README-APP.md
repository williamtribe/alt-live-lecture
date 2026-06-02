# Alt Live Lecture Desktop App

크로스 플랫폼 (Mac + Windows) 데스크톱 앱입니다.

## 설치

```bash
# Electron 및 빌드 도구 설치
npm install
```

## 개발 모드 실행

```bash
# 앱 실행 (개발 모드)
npm run app:dev
```

## 프로덕션 빌드

```bash
# TypeScript 빌드
npm run build

# Mac용 빌드
npm run app:build:mac

# Windows용 빌드
npm run app:build:win

# 모두 빌드
npm run app:build:all
```

빌드된 앱은 `release/` 디렉토리에 생성됩니다.

## 기능

### 1. 녹음 (Record)
- 과목/강의명 입력
- 언어 선택 (한국어/영어/일본어/중국어)
- 녹음 시작/중지 버튼
- **실시간 전사 보기**: 2초마다 업데이트
- **슬라이드 마커**: Spacebar 또는 버튼으로 슬라이드 전환 기록

### 2. 강의 목록 (Lectures)
- 과목별 강의 목록
- 날짜, 언어, 파일 크기 표시
- 클릭해서 상세보기/편집

### 3. 시맨틱 검색 (Search)
- 자연어로 관련 슬라이드 검색
- RAG 기반 (로컬 임베딩)
- 검색 결과 미리보기

### 4. 설정 (Settings)
- OpenAI API 키 (실시간 요약용)
- 자동 전사 정리 옵션
- 자동 임베딩 생성 옵션

## 키보드 단축키

- **Space**: 슬라이드 마킹 (녹음 중)
- **Enter** (검색창에서): 검색 실행

## 파일 구조

```
alt-live-lecture/
├── app/
│   ├── main.cjs           # Electron 메인 프로세스
│   ├── preload.cjs        # Preload 스크립트
│   └── renderer/          # 프론트엔드
│       ├── index.html     # UI
│       ├── styles.css     # 스타일
│       └── app.js         # 앱 로직
├── src/                    # TypeScript 소스
├── scripts/               # Python 스크립트들
└── package.json
```

## 스크린샷

### 녹음 화면
- 왼쪽: 녹음 제어 + 슬라이드 마커
- 오른쪽: 실시간 전사 스트리밍

### 강의 목록
- 과목별 카드 레이아웃
- 메타데이터 표시

### 검색
- 검색창 + 결과 목록
- 관련도 점수 표시

## 트러블슈팅

### Python 스크립트 실행 안 됨
```bash
# Python 패키지 설치 확인
pip install -r scripts/requirements.txt
```

### 녹음이 시작되지 않음
```bash
# CLI가 제대로 빌드되었는지 확인
npm run build
```

### 임베딩 생성 실패
- 먼저 슬라이드 마커가 있어야 함
- `sentence-transformers` 설치 확인

## 개발 팁

### DevTools 열기
개발 모드에서 자동으로 열립니다:
```bash
npm run app:dev
```

### IPC 디버깅
`main.cjs`에서 console.log 확인:
```javascript
console.log('Recording started:', result);
```

### 프론트엔드 디버깅
`app/renderer/app.js`에서:
```javascript
console.log('Slide marked:', slideNumber);
```

## 향후 개선 사항

- [ ] 실시간 요약 패널 (OpenAI API)
- [ ] 강의 상세 뷰 (전사 편집)
- [ ] 슬라이드별 노트 작성
- [ ] 다크/라이트 테마
- [ ] 단축키 커스터마이징
- [ ] 강의 내보내기 (PDF, Markdown)
