import { ListSkeleton } from "@/components/admin/page-skeletons";

export default function Loading() {
  return <ListSkeleton label="metas" filters={false} rows={3} />;
}
