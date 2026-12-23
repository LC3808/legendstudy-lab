import { Suspense } from "react";
import { Admissions } from "@/components/admissions/admissions";
export const metadata = { title: "입시 LAB · LegendStudy" };
export default function Page() {
  return (
    <Suspense fallback={<p role="status">입시 정보를 불러오고 있습니다.</p>}>
      <Admissions page="university" />
    </Suspense>
  );
}
