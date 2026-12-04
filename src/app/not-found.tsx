import { Workspace } from "@/components/Workspace";
import { catalog } from "@/lib/catalog";

export default function NotFound() {
  return <Workspace providers={catalog([])} initialGuide={null} initialGuideId="missing" initialView="guide" />;
}
