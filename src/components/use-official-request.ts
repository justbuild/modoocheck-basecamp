"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { notifyOfficialDataChanged } from "@/lib/official-refresh";

/**
 * 원장이 화면에서 직접 실행하는 공식 모두출첵 작업(조회/변경)을 보내는 훅.
 * 원장 본인의 조작은 승인 절차가 없으므로 요청 한 번으로 즉시 실행된다.
 */
export type OfficialRunPhase = "idle" | "running" | "done" | "error";

export type OfficialLoad = {
  operation: string;
  request?: Record<string, unknown>;
};

export type OfficialRunState = {
  phase: OfficialRunPhase;
  message?: string;
  detail?: string;
};

export function useOfficialRequest() {
  const router = useRouter();
  const [state, setState] = useState<OfficialRunState>({ phase: "idle" });

  const runAll = useCallback(async (loads: OfficialLoad[]) => {
    setState({ phase: "running", message: "처리 중입니다…" });
    let wroteOfficialData = false;
    try {
      for (const load of loads) {
        const response = await fetch("/api/official/requests", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ operation: load.operation, request: load.request ?? {} }),
        });
        const body = await response.json().catch(() => null);
        if (!response.ok) {
          setState({ phase: "error", message: body?.error?.cause || "요청을 처리하지 못했습니다.", detail: body?.error?.resolution });
          return "ERROR";
        }
        if (body?.kind === "WRITE") wroteOfficialData = true;
      }
      setState({ phase: "done", message: "완료되었습니다." });
      // 변경 작업 후에는 열려 있는 목록 로더가 최신 목록을 다시 불러와
      // 스냅샷을 갱신하게 한다. router.refresh()만으로는 오래된 스냅샷이 그대로 보인다.
      if (wroteOfficialData) notifyOfficialDataChanged();
      router.refresh();
      return "EXECUTED";
    } catch {
      setState({ phase: "error", message: "서버에 연결하지 못했습니다." });
      return "ERROR";
    }
  }, [router]);

  const run = useCallback(async (operation: string, request: Record<string, unknown> = {}) => {
    return runAll([{ operation, request }]);
  }, [runAll]);

  const reset = useCallback(() => setState({ phase: "idle" }), []);

  return { state, run, runAll, reset, busy: state.phase === "running" };
}
