"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ConnectionHelp, connectionTitle } from "@/components/connection-help";
import { AppDialog } from "@/components/ui/dialog";
import { ConnectionContext, type ConnectionContextValue, type ConnectionProblem } from "@/components/use-connection";
import { subscribeConnectionProblem, type ConnectionStatus } from "@/lib/connection-shared";
import { notifyOfficialDataChanged } from "@/lib/official-refresh";

/** 원장이 무언가 해 줘야 풀리는 상태인지. 이럴 때만 안내 창을 스스로 띄운다. */
function needsAttention(status: ConnectionStatus) {
  return status.state !== "connected" && status.state !== "unreachable";
}

/**
 * 모두출첵 연결 상태를 화면 전체에 공유하고, 연결에 문제가 생기면 안내 창을 띄운다.
 * - 화면을 열 때 한 번 상태를 확인한다.
 * - 공식 데이터 요청이 연결 문제(IP 변경, 권한 부족 등)로 실패하면 다시 확인한다.
 * 안내 창의 버튼 하나로 연결·주소 허용·권한 추가가 끝나고, 끝나면 열린 화면이 새로 불러와진다.
 */
export function ConnectionProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [status, setStatus] = useState<ConnectionStatus | null>(null);
  // 화면을 열자마자 첫 상태 확인이 돌기 때문에 처음에는 "처리 중"이다.
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<ConnectionProblem | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const wasConnected = useRef(false);
  const running = useRef(false);

  const perform = useCallback(async (path: string, body?: Record<string, unknown>) => {
    if (running.current) return;
    running.current = true;
    try {
      const response = await fetch(path, body === undefined
        ? { cache: "no-store" }
        : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const payload = await response.json().catch(() => null);
      if (response.status === 401) {
        // 원장 로그인 세션이 끝났다. 다시 로그인하면 이어서 할 수 있다.
        router.replace("/login");
        return;
      }
      if (!response.ok || !payload?.status) {
        setError({
          cause: payload?.error?.cause || "요청을 처리하지 못했습니다.",
          resolution: payload?.error?.resolution,
        });
        return;
      }
      const next = payload.status as ConnectionStatus;
      setError(null);
      setStatus(next);
      if (needsAttention(next)) setDialogOpen(true);
      if (next.state === "connected" && !wasConnected.current && body !== undefined) {
        // 방금 연결이 풀렸다: 실패했던 목록과 서버 렌더 화면을 새로 불러온다.
        notifyOfficialDataChanged();
        router.refresh();
      }
      wasConnected.current = next.state === "connected";
    } catch {
      setError({ cause: "서버에 연결하지 못했습니다.", resolution: "잠시 뒤 다시 시도해 주세요." });
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, [router]);

  const request = useCallback((path: string, body?: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    return perform(path, body);
  }, [perform]);

  const refresh = useCallback(() => request("/api/connection"), [request]);
  const connect = useCallback((renew: boolean) => request("/api/connection/connect", { renew }), [request]);
  const allowIp = useCallback(() => request("/api/connection/allow-ip", {}), [request]);
  const grantScopes = useCallback(
    (acknowledged: string[]) => request("/api/connection/scopes", { acknowledged }),
    [request],
  );

  useEffect(() => {
    // 화면을 열 때 한 번 상태를 확인한다.
    void (async () => {
      await perform("/api/connection");
    })();
    return subscribeConnectionProblem(() => void refresh());
  }, [perform, refresh]);

  const value: ConnectionContextValue = { status, busy, error, refresh, connect, allowIp, grantScopes };

  return (
    <ConnectionContext.Provider value={value}>
      {children}
      {status && (
        <AppDialog open={dialogOpen} onOpenChange={setDialogOpen} title={connectionTitle(status)}>
          <ConnectionHelp onDone={() => setDialogOpen(false)} />
        </AppDialog>
      )}
    </ConnectionContext.Provider>
  );
}
