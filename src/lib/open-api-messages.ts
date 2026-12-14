/**
 * Open API 오류 코드를 원장이 이해할 수 있는 안내로 바꾼다.
 * cause는 "무엇이 잘못됐는지", resolution은 "어떻게 하면 되는지"다.
 * 프로그램 판단은 항상 code로 하고, 이 문구는 화면 표시에만 쓴다.
 */
type Guide = { cause: string; resolution: string };

const GUIDES: Record<string, Guide> = {
  IP_NOT_ALLOWED: {
    cause: "이 컴퓨터의 인터넷 주소가 바뀌어 모두출첵이 연결을 막았습니다.",
    resolution: "화면에 뜨는 안내 창에서 ‘이 컴퓨터 허용하기’를 누르면 바로 다시 연결됩니다.",
  },
  API_KEY_INVALID: {
    cause: "이 컴퓨터에 저장된 모두출첵 연결 키를 더는 쓸 수 없습니다.",
    resolution: "설정 → 모두출첵 연결에서 ‘다시 연결하기’를 눌러 주세요.",
  },
  API_KEY_REQUIRED: {
    cause: "모두출첵 연결 키가 없습니다.",
    resolution: "설정 → 모두출첵 연결에서 ‘연결하기’를 눌러 주세요.",
  },
  SCOPE_NOT_GRANTED: {
    cause: "이 작업에 필요한 권한이 연결 키에 없습니다.",
    resolution: "설정 → 모두출첵 연결에서 ‘권한 추가하기’를 눌러 주세요.",
  },
  SUBSCRIPTION_REQUIRED: {
    cause: "모두출첵 구독이 끝나 요청이 거절되었습니다.",
    resolution: "모두출첵 구독을 다시 시작한 뒤 이용해 주세요.",
  },
  KEY_SUSPENDED: {
    cause: "모두출첵 연결 키가 일시 정지되어 있습니다.",
    resolution: "모두출첵 Open API 키 관리 화면에서 정지를 풀어 주세요. 운영자가 건 정지는 고객센터(1522-5532)에 문의해 주세요.",
  },
  HIGH_RISK_WRITE_SUSPENDED: {
    cause: "선생님·기기 변경 기능이 일시 정지되어 있습니다.",
    resolution: "모두출첵 Open API 키 관리 화면에서 정지를 풀어 주세요.",
  },
  MESSAGE_SEND_SUSPENDED: {
    cause: "학부모 메시지 발송 기능이 일시 정지되어 있습니다.",
    resolution: "모두출첵 Open API 키 관리 화면에서 정지를 풀어 주세요.",
  },
  RATE_LIMITED: {
    cause: "짧은 시간에 요청이 너무 많았습니다.",
    resolution: "1분쯤 기다린 뒤 다시 시도해 주세요.",
  },
  NOT_FOUND: {
    cause: "찾는 대상이 없습니다. 이미 삭제되었을 수 있습니다.",
    resolution: "목록을 새로 고친 뒤 다시 확인해 주세요.",
  },
};

const OUTAGE: Guide = {
  cause: "모두출첵 서버가 응답하지 않아 요청을 마치지 못했습니다.",
  resolution: "모두출첵 서버가 일시적으로 불안정할 수 있어요. 1~2분 뒤 다시 시도하고, 계속되면 모두출첵 고객센터(1522-5532)에 문의해 주세요.",
};

export function describeOpenApiError(error: { code: string; status: number; message: string }): Guide {
  const guide = GUIDES[error.code];
  if (guide) return guide;
  if (error.status >= 500) return OUTAGE;
  // 입력 오류(INVALID_REQUEST)와 업무 규칙 위반(BUSINESS_RULE_VIOLATION)은 서버가 준 사유가 가장 정확하다.
  return { cause: error.message, resolution: "입력값을 확인한 뒤 다시 시도해 주세요." };
}
