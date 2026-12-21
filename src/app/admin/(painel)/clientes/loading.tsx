import { ListSkeleton } from "@/components/admin/page-skeletons";

export default function Loading() {
  return <ListSkeleton width="5xl" label="clientes" rows={8} />;
}
