import { StudentLab } from "@/components/labs/student";
import { buildMetadata } from "@/lib/brand";
export const metadata = buildMetadata(
  "수능 LAB",
  "시험과 성적 기록을 한곳에서 관리하세요.",
);
export default function Page() {
  return <StudentLab area="exam" page="wrong-notes/detail" />;
}
