import { observe } from "@/lib/my/analysis-evidence";
import type { Report } from "@/lib/my/evaluation-report";
type Reviews = NonNullable<Report["previousReviews"]>;
export function reviewProgress(reviews: Reviews) {
  const counts = {
    resolved: 0,
    improved: 0,
    unchanged: 0,
    recurred: 0,
    unknown: 0,
  };
  for (const { outcome } of reviews) {
    switch (outcome) {
      case "resolved":
      case "improved":
      case "unchanged":
      case "recurred":
        counts[outcome]++;
        break;
      default:
        counts.unknown++;
    }
  }
  return { ...counts, judged: reviews.length - counts.unknown };
}
export function ReviewProgress({ reviews }: { reviews?: Reviews }) {
  if (!reviews?.length) return null;
  const { resolved, improved, unchanged, recurred, unknown, judged } =
    reviewProgress(reviews);
  return (
    <section>
      <h3>보완 사항 개선율</h3>
      {judged ? (
        <>
          <strong>
            해결 {resolved}/{judged}개 ·{" "}
            {
              observe(
                "E3",
                Math.round((100 * resolved) / judged),
                "이전 개선 과제",
                reviews.map((_, i) => ["previous_reviews/" + i, null]),
                { samples: judged },
              ).value
            }
            %
          </strong>
          <progress
            style={{ display: "block", width: "100%", accentColor: "#2563eb" }}
            aria-label="판단 가능한 보완 사항 중 해결"
            max={judged}
            value={resolved}
          />
        </>
      ) : (
        <p>해결 여부를 판단할 수 있는 보완 사항이 없어요.</p>
      )}
      <p>
        일부 개선 {improved}개 · 미해결 {unchanged + recurred}개 (그중 다시
        나타난 보완점 {recurred}개)
      </p>
      <p>판단 불가 {unknown}개는 개선율 계산에서 제외했어요.</p>
    </section>
  );
}
