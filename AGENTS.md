<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# 모두출첵 베이스캠프 개발 가이드

이 문서는 이 저장소에서 작업하는 모든 코딩 에이전트(Codex 등)가 반드시 따라야 하는 규칙입니다.
사용자는 대부분 개발 지식이 없는 학원 원장입니다. 설명은 쉬운 한국어로, 전문용어는 처음 나올 때
한 문장으로 풀어서 답하세요.

## 이 프로젝트가 무엇인가

모두출첵(학원 출결·원비 관리 서비스) 위에 학원장이 자기 학원만의 기능을 얹는 **자체 관리시스템
스타터**입니다. 공식 데이터(학생·출결·원비·공지)는 모두출첵 Core에 그대로 두고, Basecamp는
안전한 중간 창구(BFF)와 자체 데이터 저장소 역할만 합니다.

```text
원장 브라우저 ──→ Basecamp BFF(/api/*) ──┬→ 모두출첵 Core (원장 직접 조작, upstream.ts)
                                          └→ modoocheck5-agent-api (AI 작업·위임 작업, agent-api.ts)
                        │
                        └──→ Basecamp SQLite (세션 / 자체 데이터 / 스냅샷 / 로컬 감사)
```

## 절대 경계 (어기면 안 되는 규칙)

1. **브라우저는 이 앱의 `/api/*`만 호출한다.** Client Component에서 Agent API나 모두출첵
   Core를 직접 호출하지 않는다.
2. **외부 호출 지점은 두 곳뿐이다.** 모두출첵 Core 직접 호출은 `src/lib/upstream.ts`,
   Agent API 호출은 `src/lib/agent-api.ts`. 두 곳 모두 응답을 Zod로 검증한다. 다른 파일에서
   `fetch`로 외부를 부르지 않는다.
3. **두 가지 데이터 접근 경로를 혼동하지 않는다.**
   - 원장이 Basecamp 화면에서 직접 누른 조회/변경 → 승인 절차 없이 원장 세션 토큰으로
     upstream을 바로 호출 (`src/lib/official.ts` → `upstream.ts`).
   - AI 위임 클라이언트(enrollment code로 등록된 외부 에이전트)의 작업 → Agent API의
     요청 생성 → 원장 승인 → 1회 실행 계약을 반드시 거친다.
   - 원장이 Basecamp에서 직접 요청한 범용 LLM 작업 → 원장 세션 토큰으로 Agent API의
     `/v1/ai/jobs`를 호출한다. 이 경로는 위임 토큰이나 위임 승인 절차를 사용하지 않는다.
4. **공식 데이터를 복제해 진실의 원천으로 만들지 않는다.** 학생·출결·원비·공지를 Basecamp DB에
   따로 저장해 관리하는 테이블을 만들지 않는다. `official_snapshots`는 표시용 캐시일 뿐이다.
5. **비밀값을 남기지 않는다.** 원장 비밀번호, 원장 토큰 원문, enrollment code, locator, CSRF,
   challenge, assertion, 위임 토큰을 로그·설정·로컬 감사·URL·localStorage 같은 영구 저장소에
   절대 저장하지 않는다. 원장 비밀번호와 토큰 원문은 브라우저 상태에도 두지 않는다. 원장에게
   보여줘야 하는 일회성 값(enrollment code, 승인 challenge)은 화면 메모리(React state)에만 잠시
   두고, 만료하거나 화면을 떠나면 버린다. 원장 토큰은 AES-256-GCM으로 암호화해 SQLite에만 두고,
   브라우저에는 의미 없는 HttpOnly 세션 id만 준다.
6. **로컬 캐시·사본은 로그인 계정별로 분리한다.** `official_snapshots`·`publication_responses`처럼
   원장 데이터를 담는 로컬 테이블은 `owner_account` 컬럼을 갖고, 저장·조회 모두 현재 세션의
   계정을 조건으로 건다. 한 PC에서 다른 원장 계정으로 로그인하면 이전 계정의 데이터가 보이면
   안 된다. 새 로컬 테이블도 같은 규칙을 따른다.
7. **호환성 레이어를 만들지 않는다.** 낡은 코드는 별칭이나 폴백을 남기지 말고 근원에서 고친다.

## 코드 배치 지도

| 위치 | 역할 |
| --- | --- |
| `src/app/(workspace)/` | 로그인 후 화면 (대시보드 · 학생관리 · 승인 · 설정). 새 화면은 여기에 추가 |
| `src/app/api/` | BFF Route Handler. 브라우저가 부르는 유일한 서버 진입점 |
| `src/app/login/` | 원장 로그인 화면 |
| `src/components/` | shadcn/ui 기반 화면 컴포넌트 |
| `src/db/schema.ts` | Basecamp 자체 테이블 정의 (Drizzle) |
| `src/lib/official-catalog.ts` | 화면이 쓸 수 있는 공식 작업 허용 목록 + 입력/스냅샷 스키마 |
| `src/lib/official.ts` | 공식 작업 실행 파이프라인 (원장 직접 실행 + 조회 스냅샷 저장) |
| `src/lib/upstream.ts` | 모두출첵 Core 직접 호출 클라이언트 (원장 세션 토큰) |
| `src/lib/agent-api.ts` | Agent API typed client (원장용 LLM 작업 + AI 위임 작업 + 학생 게시물) |
| `src/lib/publication-inbox.ts` | 학생 게시물 응답 우편함 회수 파이프라인 (로컬 사본 sync·조회·기능별 검증 분류) |
| `src/lib/session.ts` | 원장 세션 생성/검증/폐기 + 로컬 감사(`audit`) |
| `src/lib/crypto.ts` | AES-256-GCM 암호화 |

## UI/UX 가이드

화면을 새로 만들거나 고칠 때 지키는 규칙입니다. 사용자는 개발 지식이 없는 원장님이므로,
화면은 설명서 없이 바로 쓸 수 있어야 합니다.

### 1. 색상은 의미 토큰으로만 쓴다

`zinc-950`, `bg-white`처럼 색상값을 직접 박아 넣지 않는다. "이 색이 무슨 역할인가"를
이름으로 쓰는 테마 토큰(`globals.css`의 `:root` 변수에서 오는 Tailwind 클래스)만 사용한다.
토큰으로 통일하면 화멧곳곳의 색이 저절로 일치하고, 나중에 다크 모드를 켜도 그대로 동작한다.

| 하드코딩 (금지) | 대신 쓸 토큰 | 역할 |
| --- | --- | --- |
| `bg-zinc-950 text-white` | `bg-primary text-primary-foreground` | 가장 중요한 버튼·강조 박스 |
| `hover:bg-zinc-800` | `hover:bg-primary/80` | 강조 요소 호버 |
| `bg-zinc-100 text-zinc-950` (활성 메뉴) | `bg-muted text-foreground` | 선택된 항목 |
| `hover:bg-zinc-100` | `hover:bg-muted` | 호버 배경 |
| `bg-white` (카드·패널) | `bg-card` / `bg-popover` (다이얼로그) | 떠 있는 표면 |
| `bg-zinc-50` (페이지 바탕) | `bg-muted/40` | 콘텐츠 뒷바탕 |
| `bg-zinc-200` (스켈레톤) | `bg-muted` | 로딩 자리표시자 |
| `border-zinc-200` | `border-border` | 경계선 |
| `text-zinc-700` 등 보조 글자 | `text-muted-foreground` | 덜 중요한 글자 |

예외로 하드코딩 색을 유지하는 곳은 세 군데뿐이다. 이유를 주석으로 남긴다.

- 로그인 화면 왼쪽 다크 소개 패널 (의도된 브랜드 다크 디자인)
- 대시보드의 amber 온볼딩 카드 (눈에 띄어야 할 안내)
- 승인 대기 개수의 red 배지 (긴급 신호)

### 2. 페이지 헤더는 PageHeader로 통일한다

모든 화면 상단은 `src/components/page-header.tsx`의 `PageHeader`를 쓴다. 직접
`<header>` 마크업을 새로 만들지 않는다.

```tsx
<PageHeader
  kicker="OFFICIAL DATA"        // 작은 분류 라벨 (선택)
  title="학생관리"              // 화면 이름 (필수)
  description="학생 명단을 관리하고 새 학생을 등록하세요."  // 한 줄 설명 (선택)
>
  <StudentCreateDialog />       // 우측 액션 버튼 (선택)
</PageHeader>
```

### 3. 레이아웃과 간격

- 페이지 최상위는 `space-y-8`(설정 하위 화면처럼 이미 레이아웃이 잡아준 곳은 `space-y-4`)로
  섹션 간격을 맞춘다. 콘텐츠 폭은 AppShell이 `max-w-5xl`로 잡아주므로 페이지에서 다시 잡지
  않는다.
- 묶음 콘텐츠는 `Card`에 담고, 카드 안 소제목은 `CardHeader`/`CardTitle`/`CardDescription`을
  쓴다. 카드 밖 섹션 제목은 `text-xl font-semibold tracking-tight` + 한 줄 설명
  (`text-sm text-muted-foreground`) 패턴을 따른다.
- 반응형은 모바일부터 쌓는다. 좁은 화면에서 가로 스크롤이 필요한 표만 `overflow-x-auto`를
  허용하고, 페이지 전체가 가로로 새어 나가면 안 된다.

### 4. 상태 표현: 로딩 · 빈 화면 · 오류

- **로딩**: 자리표시자(스켈레톤)는 `animate-pulse` + `bg-muted`로 실제 레이아웃과 비슷한
  모양으로 그린다. 부분 로딩은 `LoaderCircle` 스피너 + 안내 문구에 `role="status"`를 단다.
  버튼은 처리 중 `disabled` + 스피너 + "…중" 문구로 바꾼다.
- **빈 화면**: 데이터가 없을 때는 빈 공간으로 두지 않고, 무엇이 비었는지와 다음에 무엇을
  하면 되는지를 쉬운 말로 안내한다 (예: "조회한 목록에 학생이 없습니다.").
- **오류**: 서버가 준 `cause`(무엇이 잘못됐는지)와 `resolution`(어떻게 하면 되는지)을 함께
  보여준다. 화면에는 `role="alert"` 또는 `Alert variant="destructive"`를 쓰고, 날것의
  기술 오류 메시지를 그대로 노출하지 않는다.

### 5. 상호작용과 접근성

- 다른 화면으로 이동하면 `<Link>`, 화면 안에서 일어나는 동작(패널 열기, 제출 등)이면
  `<button type="button">`을 쓴다. div에 onClick을 달지 않는다.
- 글자 없이 아이콘만 있는 버튼에는 반드시 `aria-label`을 단다. 아이콘은 lucide-react만 쓴다.
- 비동기 안내는 `role="status"`, 오류는 `role="alert"`로 스크린리더가 읽을 수 있게 한다.
- 키보드만으로도 쓸 수 있어야 한다: 상세 패널·다이얼로그는 Esc로 닫히고, 초점 테두리
  (focus-visible 링)를 지우지 않는다.
- 상세 보기는 `RightSidePanel` 패턴을 따른다: 넓은 화면(1920px 이상)에서는 콘텐츠 옆에
  도킹, 그 아래에서는 overlay로 뜨고, 백드롭 클릭·Esc로 닫는다. 새 패널을 만들 때 이
  컴포넌트를 재사용한다.

### 6. 숫자·날짜 표시

- 숫자가 나엄되는 자리(표, 개수, 시각)에는 `tabular-nums`를 붙여 자릿수가 흔들리지 않게 한다.
- 날짜·시각은 한국어 형식(`Intl.DateTimeFormat("ko-KR", …)`, `formatYmdDot` 등 기존 헬퍼)으로
  표시한다.
- 값이 없는 칸은 비우지 말고 대시(`—`)로 표시한다.

### 7. 문구 톤

- 버튼·안내·오류 문구는 쉬운 한국어로 짧게 쓴다. 전문용어가 필요하면 바로 풀어쓴다
  (예: "등록 코드(일회용 연결 암호)").
- 버튼 문구는 동작이 바로 읽히게 쓴다 ("저장", "등록 코드 발급"). 처리 중에는 "…중"을 붙인다
  ("발급 중…").
- 원장님을 부를 때는 "원장님"으로 통일한다.


## 자주 하는 확장 작업 레시피

### 1. 자체 데이터 기능 추가 (상담 기록, 태그, 메모 등)

1. `src/db/schema.ts`에 테이블을 추가한다.
2. `npm run db:generate`로 migration 파일을 만들고 **함께 커밋**한다.
3. `npm run db:migrate`로 적용한다.
4. 조회/저장은 세션 검증을 거친 Server Component 또는 `/api/*` Route Handler에서만 한다.
5. 공식 학생과 연결할 때는 학생 uuid만 참조로 저장한다. 이름·전화번호 등 공식 필드를 복제하지
   않는다.

### 2. 새 화면 추가

1. `src/app/(workspace)/<이름>/page.tsx`를 만든다. 기존 `students/page.tsx`를 본보기로 삼는다.
2. 왼쪽 메뉴는 기존 workspace 레이아웃/네비 컴포넌트에 항목을 추가한다.
3. 화면 상단은 `PageHeader`로 시작하고, 색상·간격·상태 표현·접근성은 위 "UI/UX 가이드"를
   따른다. 별도 디자인 시스템·새 CSS 체계를 들이지 않는다.

### 3. 새 공식 데이터 작업 추가 (조회·변경)

1. Agent API 문서(`GET {BASECAMP_AGENT_API_BASE}/v1/docs`)에서 endpoint를 확인한다. URL을
   하드코딩하지 않는다.
2. `src/lib/official-catalog.ts`의 `OFFICIAL_OPERATIONS`에 작업을 등록한다 (method, path,
   kind READ/WRITE, 입력 스키마, 조회면 snapshotKey).
3. 응답 파싱 스키마는 `.loose()`로 필요한 필드만 좁혀 통과시킨다. 알 수 없는 필드에 의존하지
   않는다.
4. 화면은 `/api/official/requests` 등 기존 BFF 경로를 통해 실행한다.
5. 조회 스냅샷은 캐시다. 오래됐으면 다시 동기화하면 되고, 알 수 없는 상태(`UNKNOWN`)를
   자동 재시도하지 않는다.

## 원장용 범용 LLM API

### 어떤 용도인가

Agent API는 원장이 모두출첵 API 키나 LLM 제공사의 API 키를 직접 관리하지 않고도 AI 기능을
사용할 수 있도록 범용 비동기 LLM 작업 기능을 제공한다. 플랫폼 서버만 OpenRouter 키를
보관하며, Basecamp와 브라우저에는 키·제공사 내부 정보·실제 모델 ID를 노출하지 않는다.

이 기능은 다음과 같이 처리가 오래 걸리거나 이미지가 필요한 AI 기능의 기반으로 사용한다.

- 문서·상담 내용 요약 및 분류
- 안내문·보고서 초안 생성
- 구조화된 JSON 결과 생성
- 사진이나 스캔 이미지를 포함한 분석
- 추후 별도 명세로 추가할 답안지 채점 등의 학원 업무 자동화

Agent API는 학원 업무에 사용할 프롬프트를 대신 결정하지 않는다. 프롬프트와 결과 해석 규칙은
Basecamp 기능이 관리한다. 자동 채점·과금 정책·플랜별 사용 한도는 범용 API 자체와 분리된
후속 기능이다.

### 제공 대상과 비용 안내

- 현재는 **활성 상태인 모두출첵 구독자에게 무료로 제공**한다.
- 현재 버전도 작업별 입력·출력 토큰 사용량을 기록한다.
- 무료 제공은 영구 보장 조건이 아니다. 실제 사용량과 운영 비용에 따라 추후 별도 요금,
  사용량 기반 과금, 플랜별 한도 또는 초과 사용 제한이 적용될 수 있다.
- 사용자 화면에 이 기능을 노출할 때는 현재 무료 제공 대상과 향후 비용이 발생할 수 있다는
  내용을 숨기지 말고 쉽게 안내한다.
- 향후 과금 정책이 추가되더라도 Basecamp가 LLM API 키를 보관하거나 직접 비용을 계산하지
  않는다. 플랫폼이 기록한 사용량과 서버 정책을 진실의 원천으로 사용한다.

### 공개 API

| API | 역할 |
| --- | --- |
| `POST /v1/ai/jobs` | AI 작업을 접수하고 `{ job_id }`를 받는다 |
| `GET /v1/ai/jobs/:id/events` | SSE로 queued/running/완료 상태와 heartbeat를 받는다 |
| `GET /v1/ai/jobs/:id` | 연결이 끊겼을 때 상태를 복구하거나 최종 결과를 조회한다 |

모델은 외부에 실제 모델명을 노출하지 않고 `standard` 또는 `vision` tier로 요청한다.
현재 플랫폼은 OpenRouter를 통해 여러 제공사의 모델을 교체·시험할 수 있지만, Basecamp 코드는
특정 제공사나 모델 ID에 의존하면 안 된다.

### Basecamp에서 사용하는 순서

1. 브라우저는 Basecamp의 `/api/*` Route Handler만 호출한다.
2. Route Handler는 Basecamp 세션을 검증하고 복호화한 원장 세션 토큰을 서버 안에서만 사용한다.
3. `src/lib/agent-api.ts`가 원장 토큰을 `x-access-token` 헤더로 넣어
   `POST /v1/ai/jobs`를 호출한다.
4. 요청에는 기능이 관리하는 `purpose`, `model_tier`, `messages`를 넣는다. 결과 형식이 정해져
   있으면 지원 범위 안의 `output_schema`를 함께 보낸다.
5. 화면은 Basecamp BFF를 통해 SSE 상태를 중계받는다. 브라우저가 Agent API에 직접 연결하면
   안 된다.
6. SSE 연결이 끊기거나 페이지를 다시 열었으면 `GET /v1/ai/jobs/:id`로 상태를 복구한다.
7. 완료 결과는 기능별 Zod 스키마로 다시 검증한 뒤 화면에 사용한다.

### 요청 규칙

- `standard` tier에는 이미지를 보내지 않는다.
- 이미지가 필요하면 `vision` tier를 사용한다.
- 이미지는 장당 최대 5MiB, 최대 4장, 전체 최대 15MiB다.
- 전체 POST 본문은 25MiB를 넘지 않는다.
- 한 원장은 동시에 최대 10개의 활성 작업을 가질 수 있다.
- 요청은 원장당 분당 60회로 제한된다.
- 구조화된 결과의 `output_schema`는 객체 루트, 명시적인 `required`,
  `additionalProperties: false`를 사용하는 제한된 비재귀 JSON Schema만 허용한다.

### 반드시 지킬 보안 경계

- OpenRouter 키나 다른 LLM 제공사 키를 Basecamp 환경변수·DB·브라우저·로그에 복사하지 않는다.
- 위임용 Bearer 토큰으로 `/v1/ai/jobs`를 호출하지 않는다. 이 API는 원장 세션 토큰 전용이다.
- 원장 토큰, 프롬프트의 민감 정보, 이미지 원문을 URL이나 로그에 남기지 않는다.
- Agent API 응답에서 제공사명이나 모델 ID를 추측해 화면 계약으로 만들지 않는다.
- SSE를 유일한 상태 저장소로 취급하지 않는다. 작업 DB가 진실의 원천이므로 연결이 끊기면
  GET 조회로 복구한다.
- `429`를 받으면 `Retry-After`를 따르고, 무제한 자동 재시도를 만들지 않는다.
- 실패 결과의 `error.code`, `cause`, `resolution`은 사용자에게 쉬운 말로 안내하되 내부 오류나
  원본 제공사 응답을 추가로 노출하지 않는다.

## 케이스별 가이드 (필요할 때만 읽는 상세 지침)

이 파일에는 모든 작업에 해당하는 규칙만 남긴다. 특정 기능 유형에만 해당하는 상세 지침은
`docs/guides/`에 파일로 분리되어 있다. 매 세션 전부 읽을 필요는 없고, **아래 표에서 지금
요청과 맞는 가이드를 찾아 작업 시작 전에 그 파일 전체를 읽는다.**

| 요청이 이런 내용이면 | 먼저 읽을 가이드 |
| --- | --- |
| 학생별 맞춤 퀴즈, 문제 생성, 오답 분석, 수업자료·문제지(A4 인쇄) | `docs/guides/learning-content.md` |

가이드 운영 규칙:

- 표에 없는 새로운 기능 유형을 구현했고 앞으로도 반복될 것 같으면, 그 작업에서 확정된
  계약(데이터 구조·경계·검증 규칙)을 `docs/guides/<이름>.md`로 정리하고 **이 표에 한 줄
  등록**한다. 등록하지 않은 가이드는 없는 것과 같다.
- 가이드에는 매번 달라져도 되는 구현 절차가 아니라, 달라지면 안 되는 **계약과 경계**를
  적는다. 화면·코드 세부는 그때의 작업이 정한다.
- 가이드가 이 파일의 절대 경계·UI/UX 가이드·검증 규칙과 충돌하면 이 파일이 이긴다.
- 기존 가이드와 실제 코드가 어긋난 것을 발견하면 가이드를 같은 작업에서 고친다.
  낡은 가이드를 방치하지 않는다.

## 서버 실행 규칙 (운영 모드 고정)

원장님 PC에서 이 앱은 **평소에 production(운영) 모드로 실행한다.** `npm run dev`(개발 서버)는
화면 왼쪽 아래에 Next.js 개발용 플로팅 버튼이 뜨고, 페이지를 처음 열 때마다 컴파일이 돌아
느리기 때문에 원장님용 실행 방식으로 쓰지 않는다.

- 서버 시작·재시작은 `npm run restart` 하나로 한다. 이 명령은 ① production 빌드 →
  ② 이전에 restart로 띄운 서버 종료(`.server.pid` 기록 기준) → ③ 새 서버 백그라운드 실행을
  순서대로 수행한다 (`scripts/restart.mjs`). 빌드가 실패하면 기존 서버는 건드리지 않고
  중단된다.
- 포트는 Next.js 기본 규칙을 그대로 따른다: 기본 3000이며, 필요하면 `PORT` 환경변수로
  바꾼다. 접속 주소는 restart 출력(`http://localhost:3000`)으로 확인해 원장님께 안내한다.
- **코드를 변경한 작업을 마칠 때마다, 검증(`npm run ci`) 통과 후 반드시 `npm run restart`를
  실행해 변경사항이 실제 화면에 반영되게 한다.** 재시작 없이 "완료"라고 보고하지 않는다.
- 서버 로그는 프로젝트 루트의 `server.log`에서 확인한다 (git에는 올라가지 않는다).
- `npm run dev`는 에이전트가 디버깅 목적으로 잠깐 쓸 수는 있지만, 작업을 끝낼 때는 반드시
  종료하고 `npm run restart`로 운영 서버를 되살려 놓는다.

## 검증

- 작업을 끝냈다고 말하기 전에 반드시 `npm run ci`를 통과시킨다
  (ESLint + TypeScript + Vitest + production build).
- `npm run ci` 통과 후에는 `npm run restart`로 운영 서버를 재시작해 원장님이 변경된 화면을
  바로 볼 수 있게 한다 (위 "서버 실행 규칙" 참조).
- 새 로직에는 초점 있는 테스트를 추가한다 (`src/lib/*.test.ts` 패턴, Vitest).
- 서버 전용 모듈은 `import "server-only"`로 시작해 브라우저 번들에 새어 나가지 않게 한다.

## 사용자 응대 원칙

- 원장이 요청한 기능이 절대 경계(공식 데이터 복제, 비밀값 저장, 브라우저 직접 호출)를 어기면,
  왜 안 되는지 한 번 쉽게 설명하고 경계 안에서 되는 대안을 제시한다.
- 파괴적인 작업(테이블 삭제, migration 되돌리기, 데이터 삭제)은 실행 전에 반드시 확인을 받는다.
- 변경을 마치면 무엇이 어떻게 바뀌었는지 비전공자 눈높이로 요약해 준다.
