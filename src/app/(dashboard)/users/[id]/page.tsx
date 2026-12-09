import { UserDetailPage } from "@/features/users/user-detail-page";

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.JSX.Element> {
  const { id } = await params;
  return <UserDetailPage id={id} />;
}
