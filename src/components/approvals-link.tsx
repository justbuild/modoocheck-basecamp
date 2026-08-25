"use client";

import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { usePendingApprovals } from "@/lib/pending-approval";

// 내비 버튼의 확인 주기. 탭으로 돌아올 때는 훅이 즉시 다시 확인하므로 이 주기는
// 탭을 계속 보고 있을 때의 상한선이다.
const POLL_INTERVAL_MS = 10000;

export function ApprovalsLink() {
  const { approvals } = usePendingApprovals(POLL_INTERVAL_MS);
  const count = approvals.length;
  const pending = count > 0;

  return (
    <Link
      href="/approvals"
      aria-label={pending ? `AI 작업 승인 (검토할 요청 ${count}건)` : "AI 작업 승인"}
      className="relative flex items-center gap-3 rounded-xl bg-primary px-3 py-2.5 text-sm font-semibold text-primary-foreground shadow-md shadow-primary/10 transition hover:bg-primary/80"
    >
      <ShieldCheck className="size-4" />
      AI 작업 승인
      {pending && (
        <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-400 opacity-75" />
          <span className="relative inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white tabular-nums ring-2 ring-card">
            {count > 99 ? "99+" : count}
          </span>
        </span>
      )}
    </Link>
  );
}
