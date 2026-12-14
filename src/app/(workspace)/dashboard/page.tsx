import { Sparkles } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";
import { StudentTrendChart } from "@/components/student-trend-chart";
import { buildMonthlyTrend, type MonthlyCount } from "@/lib/student-trend";
import { seoulToday } from "@/lib/dates";
import { readSnapshot, runOfficialOperation } from "@/lib/official";
import { currentOwnerSession } from "@/lib/session";

export const metadata = { title: "대시보드" };

export default async function DashboardPage() {
  const session = await currentOwnerSession();
  let trend: MonthlyCount[] | null = null;
  if (session) {
    try {
      await runOfficialOperation(session, "students.list", {});
      trend = buildMonthlyTrend(readSnapshot(session.account, "students")?.data, seoulToday(), 12);
    } catch {
      trend = null;
    }
  }

  return (
    <div className="space-y-8">
      <PageHeader kicker="BASECAMP OVERVIEW" title="대시보드" description="우리 학원 현황을 한눈에 확인하세요." />
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">월간 학생 수 추이</CardTitle>
          <CardDescription>최근 12개월 동안 시스템에 등록된 학생 수입니다.</CardDescription>
        </CardHeader>
        <CardContent>
          {trend ? (
            <StudentTrendChart trend={trend} />
          ) : (
            <p className="py-16 text-center text-sm text-muted-foreground">학생 데이터를 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.</p>
          )}
        </CardContent>
      </Card>
      <Card className="border-dashed">
        <CardContent className="flex items-start gap-4 py-6">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground">
            <Sparkles className="size-5" />
          </span>
          <div>
            <p className="text-base font-semibold">원하는 대시보드를 AI에게 요청해 보세요</p>
            <p className="mt-1 text-sm text-muted-foreground">
              “이번 달 신규 등록 학생 수를 보여줘”, “그룹별 출석률을 비교해줘”처럼 말하면 AI가 이 화면에 새로운 지표를 만들어 줍니다.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
