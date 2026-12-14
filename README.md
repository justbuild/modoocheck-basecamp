<p align="center">
  <img src="public/img/modoocheck-logo.svg" alt="모두출첵" width="212" />
</p>

<h1 align="center">모두출첵 베이스캠프</h1>

> 모두출첵 **Open API** 위에서 학원장과 AI가 함께 확장해 나가는 **AI-native 자체 관리시스템 스타터**입니다.

공식 데이터(학생·출결·원비·공지)는 그대로 모두출첵에 두고 Open API로 읽고 씁니다. Basecamp는 **안전한 연결 계층(BFF)** 과 **자체 데이터 저장소** 역할만 합니다. 여기에 상담 기록, 커스텀 태그, 자동화 규칙 같은 우리 학원만의 기능을 얹어 나갑니다.

---

## 아키텍처

```text
Owner browser ──→ Basecamp BFF ──┬→ 모두출첵 Open API   — 공식 데이터, API 키 (open-api.ts)
                       │         └→ 모두출첵 키 관리 주소 — 원장 로그인·키 발급·허용 IP·권한 (key-admin.ts)
                       │
                       └──────→ Basecamp SQLite (세션 / API 키(암호화) / 자체 데이터 / 스냅샷 / 로컬 감사)
```

| 경계 | 규칙 |
| --- | --- |
| 브라우저 | Basecamp의 `/api/*`만 호출합니다. 모두출첵을 직접 호출하지 않습니다. |
| Basecamp 서버 | 외부를 호출하는 유일한 지점입니다. 공식 데이터는 `src/lib/open-api.ts`, 로그인·키 관리는 `src/lib/key-admin.ts`뿐이며 모든 응답을 Zod로 검증합니다. |
| API 키 | 공식 데이터 호출에만 씁니다. AES-256-GCM으로 암호화해 SQLite에만 저장하고, 화면에는 앞부분만 보여줍니다. |
| 원장 로그인 세션 | 키 발급·갱신과 허용 IP·권한 변경에만 씁니다. 길어도 6시간이며 암호화해 SQLite에만 둡니다. 브라우저에는 opaque HttpOnly session id만 전달합니다. |
| 허용 IP | 모두출첵이 거절 응답에 적어 준 "이 컴퓨터의 주소"만, 원장이 버튼을 눌렀을 때 등록합니다. |
| Basecamp DB | 상담 기록, 커스텀 태그, 자동화 규칙 등 자체 데이터의 저장소입니다. 공식 데이터를 복제하지 않습니다. 스냅샷·키는 로그인 계정별로 분리됩니다. |

## 포함 기능

- **원장 로그인 BFF** — 암호화된 서버 세션, 로그아웃 및 세션 폐기
- **버튼 하나로 연결** — 처음 로그인하면 안내 창이 뜨고, "연결하기"를 누르면 Open API 키 발급과 이 컴퓨터 등록이 자동으로 끝납니다. 키를 복사하거나 IP 주소를 알아볼 필요가 없습니다.
- **인터넷 주소가 바뀌어도 클릭 한 번** — 집·학원 인터넷은 주소가 가끔 바뀝니다. 그러면 "인터넷 주소가 바뀌었어요" 창이 저절로 뜨고, "이 컴퓨터 허용하기"만 누르면 새 주소가 등록되어 하던 일을 이어갈 수 있습니다.
- **필요한 권한만** — 화면이 쓰는 기능에 필요한 권한만 키에 요청합니다. 기능을 추가해 권한이 더 필요해지면 "권한 추가하기"를 안내하고, 되돌릴 수 없는 일(원비 환불, 메시지 발송 등)을 하는 권한은 경고를 확인한 뒤에만 켭니다.
- **학생관리 / 그룹관리** — 학생·그룹 목록과 최근 출석일 조회, 학생 등록, 그룹 생성/이름 변경/삭제
- **대시보드** — 월간 학생 수 추이
- **로컬 감사 기록** — 비밀값을 제외한 Basecamp 자체 활동 로그
- SQLite + Drizzle migration, shadcn/ui 기반 반응형 백오피스

## 시작하기

모두출첵을 **구독 중인 원장 계정**이 필요합니다. Open API에는 추가 요금이 없습니다.

```bash
cp .env.example .env.local   # 세션 키 하나만 채우면 됩니다
npm install
npm run db:migrate
npm run restart              # 운영 서버 실행. 출력된 주소를 브라우저로 엽니다
```

세션 키 생성:

```bash
openssl rand -base64 32 | tr '+/' '-_' | tr -d '='
```

그다음은 화면에서 합니다.

1. 모두출첵 원장 계정으로 로그인합니다.
2. "모두출첵과 연결하기" 창에서 **연결하기**를 누릅니다.
3. 끝입니다. 학생관리 메뉴에 우리 학원 학생이 보입니다.

> 이 계정으로 이미 다른 프로그램용 Open API 키를 발급해 두었다면, 연결할 때 그 키가 새 키로
> 바뀌고 기존 프로그램은 멈춥니다(키는 계정당 하나이고, 원문은 발급할 때만 볼 수 있습니다).
> 화면이 이 점을 먼저 알려 주고 확인을 받습니다.

## 환경 변수

| 변수 | 설명 | 기본값 |
| --- | --- | --- |
| `BASECAMP_SESSION_KEY` | 세션·API 키 암호화용 32바이트 base64url 키 (필수 교체). 바꾸면 저장된 연결을 다시 맺어야 합니다 | — |
| `DATABASE_FILENAME` | Basecamp 자체 SQLite 파일명 | `basecamp.db` |
| `BASECAMP_OPEN_API_BASE` | 모두출첵 Open API 호출 주소 | `https://open-api.modoocheck.com/v1` |
| `BASECAMP_KEY_ADMIN_BASE` | 원장 로그인·키 관리 주소 | `https://prod-api.modoocheck.com` |

## 스크립트

| 명령 | 설명 |
| --- | --- |
| `npm run restart` | production 빌드 → 기존 서버 종료 → 운영 서버 백그라운드 실행 (기본 실행 방법) |
| `npm run dev` | 개발 서버 — 디버깅용. 평소 실행에는 쓰지 않음 |
| `npm run db:generate` | 스키마 변경 후 migration 생성 |
| `npm run db:migrate` | migration 적용 |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript 검사 |
| `npm test` | Vitest |
| `npm run ci` | lint + typecheck + test + production build |

## 프로젝트 구조

```text
src/
├── app/
│   ├── (workspace)/        # 로그인 후 화면 (대시보드 · 학생관리 · 설정)
│   ├── api/                # BFF 라우트 (세션, 연결, 공식 작업, 헬스)
│   └── login/              # 원장 로그인
├── components/             # shadcn/ui 기반 화면 컴포넌트 (connection-*: 연결 안내 창·설정 화면)
├── db/                     # Drizzle 스키마, 연결, migration 실행기
└── lib/
    ├── open-api.ts         # 모두출첵 Open API 클라이언트 (API 키, Zod 검증)
    ├── key-admin.ts        # 원장 로그인 + 키 관리 클라이언트 (원장 로그인 세션, Zod 검증)
    ├── connection.ts       # 연결 상태 판정 · 연결 · 이 컴퓨터 주소 허용 · 권한 추가
    ├── official-catalog.ts # 화면이 쓸 수 있는 공식 작업 허용 목록 (경로 · 필요 권한 · 스키마)
    ├── official.ts         # 공식 작업 실행 파이프라인(API 키로 호출 → 조회 스냅샷 저장)
    ├── session.ts          # 원장 세션 생성/검증/폐기 + 로컬 감사
    └── crypto.ts           # AES-256-GCM 암호화
```

## 연결이 동작하는 방식

```text
화면에서 학생 목록 요청
   └→ Basecamp가 API 키로 Open API 호출
        ├ 성공 → 목록 표시
        └ 403 IP_NOT_ALLOWED (지금 주소: 203.0.113.50)
             └→ "인터넷 주소가 바뀌었어요" 창이 뜸
                  └→ [이 컴퓨터 허용하기] 클릭
                       └→ 원장 로그인 세션으로 허용 IP를 새 주소로 교체
                            └→ 열려 있던 화면이 저절로 다시 불러와짐
```

- 등록하는 주소는 화면이 보낸 값이 아니라 모두출첵이 알려 준 값입니다. 이 컴퓨터가 전에 등록한
  옛 주소만 새 주소로 바꾸고, 다른 프로그램이 넣어 둔 허용 IP는 건드리지 않습니다.
- 자동으로 등록하지 않고 버튼을 누르게 한 것은 의도입니다. 키가 새어 나갔을 때 훔친 쪽이 스스로
  허용 목록에 들어가지 못하게 하려는 것입니다.
- 원장 로그인 세션은 길어도 6시간입니다. 끝난 뒤에 주소가 바뀌면 한 번 다시 로그인해야 합니다.
- 키 일시 정지·폐기와 사용 기록은 [모두출첵 Open API 키 관리](https://open-api.modoocheck.com/keys)에서 봅니다.

스냅샷은 캐시일 뿐이며 진실의 원천은 항상 모두출첵입니다.

## 확장 규칙

1. 자체 데이터는 `src/db/schema.ts`에 추가하고 `npm run db:generate`로 migration을 만듭니다.
2. 공식 모두출첵 데이터를 Basecamp DB에 복제해 진실의 원천으로 만들지 않습니다.
3. 브라우저 컴포넌트에서 모두출첵을 직접 호출하지 않습니다.
4. 공식 데이터 기능은 [Open API 명세](https://open-api.modoocheck.com/docs)에서 찾아 `src/lib/official-catalog.ts`의 허용 목록에 필요한 권한과 함께 등록합니다. 명세에 없는 기능은 만들지 않습니다.
5. 비밀값(비밀번호, 세션 토큰, API 키)은 로그·영구 저장소·URL에 남기지 않습니다.
6. 원장 데이터를 담는 로컬 테이블(스냅샷, 키 등)은 `owner_account` 컬럼으로 로그인 계정별로 분리합니다.

## 검증

```bash
npm run ci
```

CI는 ESLint, TypeScript, Vitest, production build를 모두 실행합니다.

## Codex 같은 AI 코딩 도구로 개발하기

이 프로젝트는 원장님이 AI 코딩 도구(Codex, Claude Code 등)와 함께 기능을 얹어 나가는 것을
전제로 만들어졌습니다. 저장소 최상위의 `AGENTS.md`에 AI가 지켜야 할 아키텍처 경계, 보안 규칙,
확장 레시피가 들어 있고, Codex는 이 파일을 자동으로 읽습니다.

시작 순서:

```bash
git clone <이 저장소 주소>
cd modoocheck-basecamp
cp .env.example .env.local   # 세션 키 채우기 (위 "시작하기" 참고)
npm install
npm run db:migrate
npm run restart              # 운영 서버 실행
codex                        # 프로젝트 폴더 안에서 실행
```

요청은 "무엇을 하고 싶은지"를 일상 언어로 말하면 됩니다. 기술 용어를 몰라도 괜찮습니다.

> - "학생마다 상담 기록을 남기고 싶어. 날짜, 상담 내용, 후속 조치를 적을 수 있게 해줘."
> - "학생 목록에서 한 달 넘게 출석이 없는 학생만 골라 보는 필터를 만들어줘."
> - "대시보드에 이번 주 출석률 그래프를 넣어줘."
> - "이번 달 원비를 아직 안 낸 학생 목록 화면을 만들어줘."

주의할 점:

- AI가 "공식 데이터를 Basecamp DB에 복사해 두겠다"고 하면 거절하세요. 학생·출결·원비·공지의
  진실의 원천은 항상 모두출첵입니다.
- 새 기능이 권한을 더 쓰게 되면 화면에 "권한을 추가해야 해요" 창이 뜹니다. 목록을 읽고 필요한
  것이 맞을 때만 누르세요. 원비 환불이나 문자 발송처럼 되돌릴 수 없는 권한은 경고가 함께 나옵니다.
- 작업이 끝나면 AI에게 `npm run ci`를 통과했는지 확인하세요. 통과 전에는 완료가 아닙니다.
- 기능이 하나 완성될 때마다 커밋해 두면 언제든 되돌릴 수 있습니다.
