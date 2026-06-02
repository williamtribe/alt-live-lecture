# Lecture Tools

강의 전사와 함께 사용하는 유틸리티 도구들입니다.

## 도구 목록

### 실시간 도구
1. **realtime-summarize.py** - 실시간 강의 요약
2. **slide-marker.py** - 슬라이드 전환 마킹

### 분석 도구
3. **extract-by-slide.py** - 슬라이드별 내용 추출
4. **embed-slides.py** - 슬라이드별 임베딩 생성 (RAG)
5. **search-slides.py** - 시맨틱 검색 (로컬 모델)

---

# 1. Real-time Lecture Summarizer

실시간으로 강의 전사 내용을 모니터링하고 OpenAI API를 사용하여 요약을 생성합니다.

## 설치

```bash
# OpenAI Python SDK 설치
pip install openai

# 또는
pip install -r scripts/requirements.txt
```

## 설정

OpenAI API 키를 환경변수로 설정:

```bash
export OPENAI_API_KEY='your-api-key-here'
```

## 사용법

### 기본 사용 (7문장마다 요약)

```bash
# 터미널 1: 강의 녹음
alt-lecture start -c ie331 -n 4-1 -l en

# 터미널 2: 실시간 요약
python3 scripts/realtime-summarize.py
```

### 문장 개수 조절

```bash
# 5문장마다 요약
python3 scripts/realtime-summarize.py 5

# 10문장마다 요약
python3 scripts/realtime-summarize.py 10
```

## 기능

- 🎓 실시간 전사 내용 모니터링 (tail -f 방식)
- 📝 N개 문장마다 자동 요약
- 🧠 이전 요약 맥락 유지 (최근 3개)
- 🎨 컬러 터미널 출력
- ⏸️ Ctrl+C로 중단 시 남은 내용도 요약

## 출력 예시

```
🎓 Real-time Lecture Summarizer
Summarizing every 7 sentences

✓ Monitoring: ~/.local/share/alt-live-lecture/transcripts/ie331/2026-03-24-4-1.txt

▸ we can only make them go up but we have to choose one of them
▸ by increasing x a little bit or by increasing y a little bit
...

────────────────────────────────────────────────────────────────────────────────
📝 Summary #1
The lecture discusses optimization problems where increasing variables X or Y 
affects the objective function positively due to positive coefficients.
────────────────────────────────────────────────────────────────────────────────
```

## 비용 절감 팁

- 문장 개수를 늘리면 API 호출 횟수 감소 (예: 10문장마다)
- `gpt-4o-mini` 모델 사용 (스크립트 기본값)
- 1시간 강의 기준 약 $0.10-0.30 예상

---

# 2. Slide Marker

강의 중 슬라이드 전환 시점을 타임스탬프와 함께 기록합니다.

## 사용법

```bash
# 터미널 1: 강의 녹음
alt-lecture start -c ie331 -n 4-1 -l en

# 터미널 2: 슬라이드 마커
python3 scripts/slide-marker.py
```

## 사용 방법

```
📊 Slide Marker
Mark slide transitions during your lecture

✓ Lecture: ie331 - 4-1
✓ Transcript: 2026-03-24-4-1.txt

Commands:
  [number]  - Mark specific slide number
  [enter]   - Mark next slide (currently: 1)
  list      - Show all markers
  quit      - Exit

Slide > [엔터]       # 슬라이드 1 마킹
✓ Marked Slide 1 at 13:23:38

Slide > [엔터]       # 슬라이드 2 마킹
✓ Marked Slide 2 at 13:28:15

Slide > 5          # 슬라이드 5로 점프
✓ Marked Slide 5 at 13:35:42

Slide > list       # 현재 마커 확인
Current slide markers:
  Slide 1 at 13:23:38 (line 0)
  Slide 2 at 13:28:15 (line 145)
  Slide 5 at 13:35:42 (line 289)
```

## 기능

- 📍 슬라이드 전환 시점 기록 (타임스탬프 + 라인 번호)
- ⚡ 빠른 마킹: 엔터만 누르면 자동 증가
- 🔢 수동 입력: 특정 슬라이드 번호로 점프
- 📋 목록 보기: 현재까지 마킹된 슬라이드 확인

## 저장 위치

슬라이드 마커는 전사 파일과 같은 위치에 `.slides.json` 확장자로 저장됩니다:

```
~/.local/share/alt-live-lecture/transcripts/ie331/
  2026-03-24-4-1.txt
  2026-03-24-4-1.slides.json  ← 슬라이드 마커
```

---

# 3. Extract by Slide

슬라이드별로 전사 내용을 추출합니다.

## 사용법

```bash
# 슬라이드 목록 보기
python3 scripts/extract-by-slide.py list

# 특정 슬라이드 내용 추출
python3 scripts/extract-by-slide.py 3

# 특정 파일에서 추출
python3 scripts/extract-by-slide.py 3 ~/.local/share/alt-live-lecture/transcripts/ie331/2026-03-24-4-1.txt
```

## 출력 예시

```
Slide 3
Timestamp: 2026-03-24T13:33:42.123456
Lines: 289-456

Content:
────────────────────────────────────────────────────────────────────────────────
So now let's move on to the simplex method
The basic idea is to start from a feasible solution
and then improve it iteratively by moving along the edges
...
────────────────────────────────────────────────────────────────────────────────

✓ Total lines: 167
```

## 활용 예시

OpenCode에서 특정 슬라이드 내용을 요약받고 싶을 때:

```bash
# 슬라이드 3 내용 추출해서 파일로 저장
python3 scripts/extract-by-slide.py 3 > slide3.txt

# OpenCode에서
"slide3.txt 읽고 핵심만 3줄로 요약해줘"
```

---

# 전체 워크플로우

## 강의 중

```bash
# 터미널 1: 강의 녹음
alt-lecture start -c ie331 -n 4-1 -l en

# 터미널 2: 슬라이드 마커 (강의 들으면서 엔터만 누르기)
python3 scripts/slide-marker.py

# 터미널 3: 실시간 요약 (선택사항)
python3 scripts/realtime-summarize.py
```

## 강의 후

```bash
# 슬라이드별 내용 확인
python3 scripts/extract-by-slide.py list

# 특정 슬라이드 복습
python3 scripts/extract-by-slide.py 5

# OpenCode로 분석
opencode
# "IE331 4-1 강의에서 슬라이드 3-5번 내용 정리해줘"
```

---

# 4. Slide Embeddings (RAG)

**로컬 모델**을 사용한 슬라이드별 임베딩 생성 및 시맨틱 검색.
비용 0원으로 강력한 검색 가능!

## 설치

```bash
pip install sentence-transformers faiss-cpu numpy

# 또는
pip install -r scripts/requirements.txt
```

## 사용법

### 1단계: 임베딩 생성

강의 끝난 후 한 번만 실행:

```bash
# 현재 강의 임베딩 생성
python3 scripts/embed-slides.py

# 또는 특정 파일 지정
python3 scripts/embed-slides.py ~/.local/share/alt-live-lecture/transcripts/ie331/2026-03-24-4-1.txt
```

출력 예시:
```
📚 Embedding Slides
Transcript: .../2026-03-24-4-1.txt

Loading embedding model: all-MiniLM-L6-v2
✓ Model loaded (dimension: 384)

✓ Loaded 15 slides
  Slide 1: So now let's move on to the simplex method...
  Slide 2: The basic idea is to start from a feasible solution...
  ...

Generating embeddings for 15 slides...
✓ Embeddings generated

Building FAISS index...
✓ Index built (15 vectors)

✓ Saved to:
  Index: .embeddings/2026-03-24-4-1.index
  Metadata: .embeddings/2026-03-24-4-1.meta.json
  Embeddings: .embeddings/2026-03-24-4-1.embeddings.npy
```

### 2단계: 시맨틱 검색

이제 자연어로 관련 슬라이드 검색 가능:

```bash
# 기본 검색 (상위 3개)
python3 scripts/search-slides.py "simplex method algorithm"

# 상위 5개 결과
python3 scripts/search-slides.py "optimization constraints" ~/.local/.../2026-03-24-4-1.txt 5

# 사용 가능한 강의 목록
python3 scripts/search-slides.py --list
```

출력 예시:
```
Loading model... ✓
Loading index... ✓
✓ Loaded 15 slides

🔍 Search Results
Query: "simplex method algorithm"

#1 Slide 3 (distance: 0.4521)
Course: ie331, Lecture: 4-1
Timestamp: 2026-03-24T13:33:42.123456

So now let's move on to the simplex method. The basic idea is to start 
from a feasible solution and then improve it iteratively by moving along 
the edges of the feasible region...
────────────────────────────────────────────────────────────────────────

#2 Slide 5 (distance: 0.6103)
Course: ie331, Lecture: 4-1
Timestamp: 2026-03-24T13:42:15.789012

The algorithm terminates when we can no longer improve the objective 
function. This is guaranteed to happen in finite time because...
────────────────────────────────────────────────────────────────────────
```

## 로컬 모델 옵션

```bash
# 기본 (빠르고 가벼움, 384차원)
python3 scripts/embed-slides.py

# 더 나은 품질 (느리지만 정확, 768차원)
python3 scripts/embed-slides.py transcript.txt all-mpnet-base-v2

# 다국어 지원 (한영 혼용 강의)
python3 scripts/embed-slides.py transcript.txt paraphrase-multilingual-MiniLM-L12-v2
```

## OpenCode와 함께 사용

검색 결과를 OpenCode로 분석:

```bash
# 1. 관련 슬라이드 검색
python3 scripts/search-slides.py "dual problem" > results.txt

# 2. OpenCode에서
opencode
# "results.txt 읽고 dual problem을 쉽게 설명해줘"
# "이 내용을 바탕으로 요약 노트 만들어줘"
```

## 파일 구조

```
~/.local/share/alt-live-lecture/transcripts/ie331/
  2026-03-24-4-1.txt                 ← 전사 파일
  2026-03-24-4-1.slides.json         ← 슬라이드 마커
  .embeddings/
    2026-03-24-4-1.index             ← FAISS 벡터 인덱스
    2026-03-24-4-1.meta.json         ← 메타데이터
    2026-03-24-4-1.embeddings.npy    ← 원본 임베딩 (선택)
```

## 장점

✅ **비용 0원**: 로컬 모델 사용, API 비용 없음
✅ **빠름**: 첫 실행 시 모델 다운로드만 필요
✅ **정확함**: 시맨틱 검색으로 키워드 없어도 찾기
✅ **프라이버시**: 강의 내용이 외부로 나가지 않음
✅ **오프라인**: 인터넷 없이도 검색 가능

## 비교: 키워드 vs 시맨틱

**키워드 검색** (grep):
```bash
grep "simplex" transcript.txt
# "simplex"라는 단어가 있는 줄만 찾음
```

**시맨틱 검색** (임베딩):
```bash
python3 scripts/search-slides.py "linear programming algorithm"
# simplex, optimization, constraints 등 관련 슬라이드 모두 찾음
```

---

# 완전한 워크플로우 (RAG 포함)

## 강의 중

```bash
# 터미널 1: 강의 녹음
alt-lecture start -c ie331 -n 4-1 -l en

# 터미널 2: 슬라이드 마킹
python3 scripts/slide-marker.py

# 터미널 3: 실시간 요약 (선택)
python3 scripts/realtime-summarize.py
```

## 강의 직후

```bash
# 임베딩 생성 (30초~1분 소요)
python3 scripts/embed-slides.py

✓ 이제 시맨틱 검색 가능!
```

## 복습/시험 준비

```bash
# 특정 주제 찾기
python3 scripts/search-slides.py "duality theorem"

# 여러 강의에서 횡단 검색
python3 scripts/search-slides.py "big O notation" ~/.../**/week*.txt

# OpenCode로 심화 분석
opencode
# "ie331 강의 전체에서 simplex method 관련 내용 찾아서 요약해줘"
```
