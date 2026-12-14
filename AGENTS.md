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
스타터**입니다. 공식 데이터(학생·출결·원비·공지)는 모두출첵에 그대로 두고, **모두출첵 Open API**로
읽고 씁니다. Basecamp는 안전한 중간 창구(BFF)와 자체 데이터 저장소 역할만 합니다.

```text
원장 브라우저 ──→ Basecamp BFF(/api/*) ──┬→ 모두출첵 Open API  (공식 데이터, API 키 — open-api.ts)
                        │                 └→ 모두출첵 키 관리 주소 (원장 로그인·키 발급·허용 IP·권한 — key-admin.ts)
                        │
                        └──→ Basecamp SQLite (세션 / API 키(암호화) / 자체 데이터 / 스냅샷 / 로컬 감사)
```

Open API의 기능 목록과 입력·출력은 아래 두 곳이 기준입니다. 추측하지 말고 여기서 확인합니다.

- 기계가 읽는 명세(OpenAPI 3.1): `https://open-api.modoocheck.com/openapi.json`
- 사람이 읽는 매뉴얼(오류 코드, 쓰기 규칙, 요청 한도, 키 관리): `https://open-api.modoocheck.com/guide`

## 절대 경계 (어기면 안 되는 규칙)

1. **브라우저는 이 앱의 `/api/*`만 호출한다.** Client Component에서 모두출첵을 직접 호출하지
   않는다. (Open API는 브라우저에서 온 요청을 거절한다.)
2. **외부 호출 지점은 두 곳뿐이다.** 공식 데이터는 `src/lib/open-api.ts`(API 키), 원장 로그인과
   키 관리는 `src/lib/key-admin.ts`(원장 로그인 세션). 두 곳 모두 응답을 Zod로 검증한다. 다른
   파일에서 `fetch`로 외부를 부르지 않는다. (이 컴퓨터의 공인 IP 확인만 `connection.ts`에 있다.)
3. **두 자격증명의 쓰임을 섞지 않는다.**
   - **API 키** → 공식 데이터 조회·변경 전부. 키가 허용한 권한(scope)과 허용 IP 안에서만 동작한다.
   - **원장 로그인 세션** → 키 발급·갱신, 허용 IP·권한 변경에만 쓴다. 이 세션으로 학생·출결 같은
     공식 데이터를 부르지 않는다. 모두출첵 내부 주소(`/service/...`)를 새로 부르지 않는다.
4. **화면이 쓰는 공식 작업은 허용 목록에 있는 것뿐이다.** `src/lib/official-catalog.ts`의
   `OFFICIAL_OPERATIONS`에 없는 작업은 BFF가 거절한다. 작업마다 필요한 권한(`scope`)을 적고,
   Basecamp는 그 권한만 키에 요청한다. 쓰지 않는 권한을 미리 켜 두지 않는다.
5. **경고가 필요한 권한은 원장이 경고를 확인한 뒤에만 켠다.** `teachers:write`, `devices:write`,
   `tuitions:write`, `messages:send`가 그렇다(계정 삭제, 카드 결제 취소, 학부모 메시지 발송처럼
   되돌릴 수 없는 일). 이 권한이 필요한 작업을 목록에 넣으면 연결 화면이 경고와 확인란을 보여 준다.
   경고를 건너뛰는 코드(확인 없이 `acknowledged_scopes`를 채우는 코드)를 만들지 않는다.
6. **허용 IP에는 모두출첵이 알려 준 이 컴퓨터의 주소만 넣는다.** 인터넷 주소가 바뀌면 모두출첵이
   `403 IP_NOT_ALLOWED`와 함께 지금 주소(`details.client_ip`)를 알려 주고, 원장이 "이 컴퓨터
   허용하기"를 누르면 그 주소를 등록한다. 브라우저가 보낸 주소나 임의의 주소·대역을 넣는 코드,
   IP 제한을 우회하는 코드를 만들지 않는다. 원장 확인 없이 자동으로 등록하지도 않는다(키를 훔친
   쪽이 스스로 허용 목록에 들어가는 길이 된다).
7. **공식 데이터를 복제해 진실의 원천으로 만들지 않는다.** 학생·출결·원비·공지를 Basecamp DB에
   따로 저장해 관리하는 테이블을 만들지 않는다. `official_snapshots`는 표시용 캐시일 뿐이다.
8. **비밀값을 남기지 않는다.** 원장 비밀번호, 원장 세션 토큰 원문, API 키 원문을 로그·설정·로컬
   감사·URL·localStorage·브라우저 상태에 두지 않는다. 원장 세션 토큰과 API 키는 AES-256-GCM으로
   암호화해 SQLite에만 두고(`sessions`, `api_connections`), 브라우저에는 의미 없는 HttpOnly 세션
   id만 준다. 화면에는 키 앞부분(`key_prefix`)만 보여 준다.
9. **로컬 캐시·사본은 로그인 계정별로 분리한다.** `official_snapshots`·`api_connections`처럼
   원장 데이터를 담는 로컬 테이블은 `owner_account` 컬럼을 갖고, 저장·조회 모두 현재 세션의
   계정을 조건으로 건다. 한 PC에서 다른 원장 계정으로 로그인하면 이전 계정의 데이터가 보이면
   안 된다. 새 로컬 테이블도 같은 규칙을 따른다.
10. **호환성 레이어를 만들지 않는다.** 낡은 코드는 별칭이나 폴백을 남기지 말고 근원에서 고친다.

## 코드 배치 지도

| 위치 | 역할 |
| --- | --- |
| `src/app/(workspace)/` | 로그인 후 화면 (대시보드 · 학생관리 · 설정). 새 화면은 여기에 추가 |
| `src/app/api/` | BFF Route Handler. 브라우저가 부르는 유일한 서버 진입점 |
| `src/app/login/` | 원장 로그인 화면 |
| `src/components/` | shadcn/ui 기반 화면 컴포넌트 |
| `src/db/schema.ts` | Basecamp 자체 테이블 정의 (Drizzle) |
| `src/lib/official-catalog.ts` | 화면이 쓸 수 있는 공식 작업 허용 목록 (Open API 경로·필요 권한·입력/응답 스키마) |
| `src/lib/official.ts` | 공식 작업 실행 파이프라인 (API 키로 호출 + 조회 스냅샷 저장) |
| `src/lib/open-api.ts` | 모두출첵 Open API 클라이언트 (API 키) |
| `src/lib/open-api-messages.ts` | Open API 오류 코드 → 원장용 안내 문구 |
| `src/lib/key-admin.ts` | 원장 로그인 + 키 관리 클라이언트 (원장 로그인 세션) |
| `src/lib/connection.ts` | 연결 상태 판정, 연결(키 발급·갱신), 이 컴퓨터 주소 허용, 권한 추가 |
| `src/lib/connection-shared.ts` | 연결 상태 형식·권한 한글 이름·경고 문구 (서버와 화면 공용) |
| `src/components/connection-*.tsx` | 연결 안내 창(자동으로 뜸)과 설정 → 모두출첵 연결 화면 |
| `src/lib/session.ts` | 원장 세션 생성/검증/폐기 + 로컬 감사(`audit`) |
| `src/lib/crypto.ts` | AES-256-GCM 암호화 |

## 모두출첵 연결이 동작하는 방식

원장은 IP 주소나 키를 직접 다루지 않는다. 화면의 버튼만 누른다.

| 상황 (`ConnectionStatus.state`) | 원장이 보는 것 | 버튼을 누르면 |
| --- | --- | --- |
| `needs_connect` (키 없음) | "모두출첵과 연결하기" | 필요한 권한 + 이 컴퓨터 주소로 키 발급, 암호화 저장 |
| `needs_connect` (다른 곳에서 만든 키 있음) | 다른 프로그램이 멈춘다는 경고 + 확인란 | 새 키로 갱신 |
| `ip_blocked` | "인터넷 주소가 바뀌었어요" | 모두출첵이 알려 준 새 주소를 허용 IP에 등록 (이 컴퓨터의 옛 주소만 교체) |
| `scope_missing` | 새로 허용할 일 목록 (+ 필요하면 경고와 확인란) | 기존 권한에 더해 켬 |
| `blocked` / `unreachable` | 사유 안내 | "다시 확인"만 가능 (구독 종료, 키 정지, 서버 장애) |

- 안내 창은 `ConnectionProvider`(로그인 후 화면 전체를 감쌈)가 띄운다. 화면을 열 때, 그리고
  공식 데이터 요청이 연결 문제로 실패했을 때 상태를 다시 확인한다.
- 화면에서 공식 데이터를 부를 때는 `useOfficialRequest` 훅을 쓴다. 이 훅이 연결 문제를 알아서
  신호한다. 직접 `fetch`로 BFF를 부르는 화면은 실패 응답의 `error.code`를
  `isConnectionProblem()`으로 확인해 `notifyConnectionProblem()`을 호출한다
  (`student-detail-panel.tsx` 참고).
- 연결이 풀리면 `notifyOfficialDataChanged()` + `router.refresh()`로 열린 화면이 새로 불러와진다.
- 원장 로그인 세션은 길어도 6시간이다. 끝나면 로그인 화면으로 돌아가고, 다시 로그인하면 이어진다.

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

예외로 하드코딩 색을 유지하는 곳은 두 군데뿐이다. 이유를 주석으로 남긴다.

- 로그인 화면 왼쪽 다크 소개 패널 (의도된 브랜드 다크 디자인)
- 성공 상태 문구의 emerald (`OfficialStatusLine`, 연결 안내 창)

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
  (예: "연결 키(이 컴퓨터가 모두출첵에 접속할 때 쓰는 열쇠)").
- 버튼 문구는 동작이 바로 읽히게 쓴다 ("저장", "이 컴퓨터 허용하기"). 처리 중에는 "…중"을 붙인다
  ("허용하는 중…").
- 화면에 API 칸 이름(`is_resting`, `group_id`)이나 권한 이름(`students:read`)을 그대로 보여 주지
  않는다. 우리말로 바꾼다 (권한은 `scopeLabel()` 사용).
- 원장님을 부를 때는 "원장님"으로 통일한다.


## 자주 하는 확장 작업 레시피

### 1. 자체 데이터 기능 추가 (상담 기록, 태그, 메모 등)

1. `src/db/schema.ts`에 테이블을 추가한다.
2. `npm run db:generate`로 migration 파일을 만들고 **함께 커밋**한다.
3. `npm run db:migrate`로 적용한다.
4. 조회/저장은 세션 검증을 거친 Server Component 또는 `/api/*` Route Handler에서만 한다.
5. 공식 학생과 연결할 때는 학생 `id`만 참조로 저장한다. 이름·전화번호 등 공식 필드를 복제하지
   않는다.

### 2. 새 화면 추가

1. `src/app/(workspace)/<이름>/page.tsx`를 만든다. 기존 `students/page.tsx`를 본보기로 삼는다.
2. 왼쪽 메뉴는 기존 workspace 레이아웃/네비 컴포넌트에 항목을 추가한다.
3. 화면 상단은 `PageHeader`로 시작하고, 색상·간격·상태 표현·접근성은 위 "UI/UX 가이드"를
   따른다. 별도 디자인 시스템·새 CSS 체계를 들이지 않는다.

### 3. 새 공식 데이터 작업 추가 (조회·변경)

1. 명세(`https://open-api.modoocheck.com/openapi.json`)에서 기능을 찾아 경로, 입력, 응답,
   필요한 권한(scope), 부수 효과, `Idempotency-Key required` 표시를 확인한다. 명세에 없는 기능은
   만들 수 없다고 원장님께 말한다. 내부 주소(`/service/...`)로 돌아가지 않는다.
2. `src/lib/official-catalog.ts`의 `OFFICIAL_OPERATIONS`에 작업을 등록한다 (method, `/v1` 뒤의
   path, kind READ/WRITE, **scope**, 입력 스키마, 조회면 snapshotKey). 칸 이름은 명세 그대로
   `snake_case`로 쓰고, 입력 스키마는 `.strict()`로 닫는다(명세에 없는 칸은 Open API가 400으로
   거절한다).
3. 응답 파싱 스키마는 `.loose()`로 필요한 필드만 좁혀 통과시킨다. 알 수 없는 필드에 의존하지
   않는다.
4. 화면은 `useOfficialRequest` 훅(`/api/official/requests`)을 통해 실행한다.
5. 새 권한이 필요해지면 따로 할 일은 없다. 연결 화면이 "권한을 추가해야 해요"를 스스로 안내한다.
   경고가 필요한 권한이면 `connection-shared.ts`의 `SCOPE_CONSENT_WARNINGS`에 매뉴얼의 경고
   문구가 있는지 확인한다.
6. 아래 "Open API 사용 규칙"을 지킨다.

### Open API 사용 규칙

| 항목 | 규칙 |
| --- | --- |
| 식별자 | 항상 문자열 `id`. 다른 것을 가리킬 때는 `<대상>_id`, `<대상>_ids` |
| 날짜·시각 | 날짜 `YYYY-MM-DD`, 월 `YYYY-MM`, 시각은 한국 시간대가 붙은 ISO 8601 (`_at`으로 끝남) |
| 금액 | 정수, 원 단위 |
| 목록 조건 | 쉼표로 구분 (`callOpenApi`에 배열을 넘기면 알아서 이어 붙인다) |
| 성공 응답 | 조회 200, 등록 201, 삭제·결과 없는 수정 204(본문 없음 → `data: null`) |
| 요청 한도 | 키마다 1분 120번. 넘으면 `429 RATE_LIMITED`. 목록을 반복해서 부르지 말고 스냅샷을 쓴다 |
| 기간 제한 | 출결 조회는 한 번에 최대 366일. 넘으면 `422 BUSINESS_RULE_VIOLATION` |

- **쓰기 요청을 자동으로 다시 보내지 않는다.** 시간 초과·연결 오류·5xx가 나면 반영됐을 수도 있다.
  먼저 조회해서 확인한다. 학생·그룹 등록은 다시 보내면 중복으로 만들어진다.
- 명세에 **Idempotency-Key required**로 표시된 기능(메시지·푸시 발송, 출결 기록, 원비 쓰기 전부,
  선생님 삭제·비밀번호 초기화, 기기 연결 끊기)은 `callOpenApi`의 `idempotencyKey`에 요청마다
  새 고유값을 넣는다. 같은 버튼을 두 번 눌러도 한 번만 실행되게 하려는 것이다.
- **모두출첵 밖의 사람에게 닿는 기능**(학부모 알림톡·문자, 카드 결제 취소, 기기 푸시, 선생님 계정
  생성·삭제)을 화면에 넣을 때는 실행 전에 무슨 일이 일어나는지 쉬운 말로 보여 주고 확인을 받는다.
  되돌릴 수 없다는 점과 발송 비용을 숨기지 않는다.
- 오류는 `error.code`로 판단한다. `message` 문구는 바뀔 수 있다. 원장에게 보여 줄 문구는
  `open-api-messages.ts`에 코드별로 둔다.
- 응답에는 미성년 학생과 보호자의 개인정보가 들어 있다. 응답 전체를 로그로 남기지 않는다.
- 바뀐 내용을 알려 주는 기능(웹훅)은 없다. 최신 상태가 필요하면 목록을 다시 읽는다.

## 케이스별 가이드 (필요할 때만 읽는 상세 지침)

이 파일에는 모든 작업에 해당하는 규칙만 남긴다. 특정 기능 유형에만 해당하는 상세 지침은
`docs/guides/<이름>.md`로 분리하고 아래 표에 등록한다. 매 세션 전부 읽을 필요는 없고, **표에서
지금 요청과 맞는 가이드를 찾아 작업 시작 전에 그 파일 전체를 읽는다.** 아직 등록된 가이드는 없다.

| 요청이 이런 내용이면 | 먼저 읽을 가이드 |
| --- | --- |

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

- 원장이 요청한 기능이 절대 경계(공식 데이터 복제, 비밀값 저장, 브라우저 직접 호출, IP 제한
  우회, 경고 없는 권한 확대)를 어기면,
  왜 안 되는지 한 번 쉽게 설명하고 경계 안에서 되는 대안을 제시한다.
- 원장이 요청한 기능이 Open API 명세에 없으면 "지금 Open API로는 할 수 없다"고 분명히 말한다.
  비슷해 보이는 다른 기능으로 몰래 바꿔 만들지 않는다.
- 파괴적인 작업(테이블 삭제, migration 되돌리기, 데이터 삭제)은 실행 전에 반드시 확인을 받는다.
- 변경을 마치면 무엇이 어떻게 바뀌었는지 비전공자 눈높이로 요약해 준다.
