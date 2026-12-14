/**
 * 모두출첵 연결 상태 — 서버(connection.ts)와 화면이 함께 쓰는 형식과 문구.
 * 이 파일은 브라우저에서도 import하므로 서버 전용 코드를 넣지 않는다.
 */
export type ConnectionKeyView = {
  keyPrefix: string;
  scopes: string[];
  allowedIps: string[];
  /** Basecamp가 "이 컴퓨터 주소"로 등록해 둔 허용 IP. 다른 곳에서 넣은 주소와 구분한다. */
  registeredIp: string | null;
};

export type ConnectionStatus =
  /** 정상. */
  | { state: "connected"; key: ConnectionKeyView }
  /** 이 컴퓨터에 저장된 키가 없거나, 저장된 키가 폐기·갱신되어 더는 쓸 수 없다. */
  | { state: "needs_connect"; hasExistingKey: boolean }
  /** 인터넷 주소가 바뀌어 허용 IP에 없다. clientIp는 모두출첵이 본 이 컴퓨터의 주소다. */
  | { state: "ip_blocked"; clientIp: string }
  /** Basecamp 화면에 필요한 권한이 키에 없다. consent는 그중 경고 확인이 필요한 권한이다. */
  | { state: "scope_missing"; missing: string[]; consent: string[] }
  /** 구독 종료나 키 정지처럼 Basecamp가 풀 수 없는 차단. */
  | { state: "blocked"; code: string; message: string }
  /** 모두출첵 서버와 통신하지 못했다. */
  | { state: "unreachable"; message: string };

const DOMAIN_LABELS: Record<string, string> = {
  students: "학생",
  attendances: "출결",
  tuitions: "원비",
  notices: "공지",
  groups: "그룹",
  teachers: "선생님",
  devices: "출결 기기",
  users: "학원 계정 정보",
  meta: "기본 정보",
};

/** `students:read` 같은 권한 이름을 화면에 보여줄 우리말로 바꾼다. */
export function scopeLabel(scope: string): string {
  if (scope === "messages:send") return "알림톡·문자 발송";
  const [domain, action] = scope.split(":");
  const label = DOMAIN_LABELS[domain] ?? domain;
  if (action === "read") return `${label} 조회`;
  if (action === "write") return `${label} 등록·수정·삭제`;
  return scope;
}

/**
 * 경고 확인이 필요한 권한과 원장에게 보여줄 경고문.
 * 문구는 모두출첵 Open API 매뉴얼("AI에게 키 관리 맡기기")의 경고를 그대로 옮긴 것이다.
 * 이 경고를 원장이 화면에서 확인한 뒤에만 해당 권한을 켠다.
 */
export const SCOPE_CONSENT_WARNINGS: Record<string, string> = {
  "teachers:write": "선생님 로그인 계정을 만들고, 지우고, 비밀번호를 초기화할 수 있습니다.",
  "devices:write": "출결 기기의 연결을 끊고, 기기로 푸시 알림을 보낼 수 있습니다.",
  "tuitions:write": "청구서를 만들고 고치고 지우며, 청구 취소·수납 처리·환불을 할 수 있습니다. 비대면결제 환불은 실제 카드 결제 취소이고, 취소·환불은 되돌릴 수 없습니다.",
  "messages:send": "학부모에게 알림톡·문자를 실제로 보낼 수 있습니다. 보낸 메시지는 되돌릴 수 없고 발송 비용이 듭니다.",
};

/** 화면이 "연결 문제"로 다뤄야 하는 오류 코드. 이 코드가 오면 연결 안내 창을 띄운다. */
const CONNECTION_PROBLEM_CODES = new Set([
  "NOT_CONNECTED",
  "IP_NOT_ALLOWED",
  "API_KEY_INVALID",
  "API_KEY_REQUIRED",
  "SCOPE_NOT_GRANTED",
]);

export function isConnectionProblem(code: unknown): boolean {
  return typeof code === "string" && CONNECTION_PROBLEM_CODES.has(code);
}

const EVENT_NAME = "basecamp-connection-problem";

/** 공식 데이터 요청이 연결 문제로 실패했음을 연결 안내 창에 알린다. */
export function notifyConnectionProblem() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT_NAME));
}

export function subscribeConnectionProblem(listener: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener(EVENT_NAME, listener);
  return () => window.removeEventListener(EVENT_NAME, listener);
}
