// AI 작업 실행 직후 열려 있는 화면들이 새로고침 없이 최신 데이터를 다시 불러오게 하는 신호.
const CHANNEL_NAME = "official-data";
const EVENT_NAME = "official-data-changed";

export function notifyOfficialDataChanged() {
  if (typeof window === "undefined") return;

  try {
    if (typeof window.BroadcastChannel === "function") {
      const channel = new window.BroadcastChannel(CHANNEL_NAME);
      channel.postMessage(EVENT_NAME);
      channel.close();
    }
  } catch {
    // 브라우저가 채널 생성을 막아도 같은 탭 신호는 계속 보낸다.
  }
  window.dispatchEvent(new Event(EVENT_NAME));
}

export function subscribeOfficialDataChanged(listener: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;

  let channel: BroadcastChannel | null = null;
  try {
    channel = typeof window.BroadcastChannel === "function"
      ? new window.BroadcastChannel(CHANNEL_NAME)
      : null;
  } catch {
    // 브라우저가 채널 생성을 막아도 같은 탭 이벤트는 구독한다.
  }
  channel?.addEventListener("message", listener);
  window.addEventListener(EVENT_NAME, listener);

  return () => {
    channel?.removeEventListener("message", listener);
    channel?.close();
    window.removeEventListener(EVENT_NAME, listener);
  };
}
