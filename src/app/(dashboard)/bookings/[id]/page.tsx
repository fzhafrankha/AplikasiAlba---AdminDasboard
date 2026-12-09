import { BookingDetailPage } from "@/features/bookings/booking-detail";

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.JSX.Element> {
  const { id } = await params;
  return <BookingDetailPage id={id} />;
}
