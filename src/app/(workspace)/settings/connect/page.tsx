import { ConnectionCard } from "@/components/connection-card";

export const metadata = { title: "모두출첵 연결" };

export default function ConnectSettingsPage() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">모두출첵 연결</h2>
        <p className="mt-1 text-sm text-muted-foreground">이 컴퓨터가 모두출첵에서 학원 정보를 불러올 수 있도록 연결을 관리합니다.</p>
      </div>
      <ConnectionCard />
    </div>
  );
}
