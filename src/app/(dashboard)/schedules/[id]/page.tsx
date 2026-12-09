import { ScheduleDetailPage } from "@/features/schedules/schedule-detail";

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.JSX.Element> {
  const { id } = await params;
  return <ScheduleDetailPage id={id} />;
}
