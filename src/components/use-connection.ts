"use client";

import { createContext, useContext } from "react";
import type { ConnectionStatus } from "@/lib/connection-shared";

export type ConnectionProblem = { cause: string; resolution?: string };

export type ConnectionContextValue = {
  /** 아직 한 번도 확인하지 못했으면 null. */
  status: ConnectionStatus | null;
  busy: boolean;
  error: ConnectionProblem | null;
  refresh: () => Promise<void>;
  connect: (renew: boolean) => Promise<void>;
  allowIp: () => Promise<void>;
  grantScopes: (acknowledged: string[]) => Promise<void>;
};

export const ConnectionContext = createContext<ConnectionContextValue | null>(null);

/** 모두출첵 연결 상태와 연결 동작. ConnectionProvider(로그인 후 화면 전체) 안에서 쓴다. */
export function useConnection(): ConnectionContextValue {
  const value = useContext(ConnectionContext);
  if (!value) throw new Error("useConnection은 ConnectionProvider 안에서만 쓸 수 있습니다.");
  return value;
}
