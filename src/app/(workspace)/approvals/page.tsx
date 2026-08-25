import { ApprovalReview } from "@/components/approval-review";
import { PageHeader } from "@/components/page-header";

export const metadata = { title: "AI 작업 승인" };

export default function ApprovalsPage() {
  return (
    <div className="space-y-8">
      <PageHeader kicker="원장 승인" title="AI 작업 승인" description="등록·수정·삭제·발송처럼 중요한 작업은 원장님이 내용을 확인한 뒤에만 실행됩니다." />
      <ApprovalReview />
    </div>
  );
}
