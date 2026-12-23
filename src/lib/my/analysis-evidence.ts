// Same in-memory projection as the native client. Never log source IDs.
const definitions = {
  G1: [
    "등급",
    "동일 등급제 이수 과목 가중 평균",
    "weighted_rank_v1",
    "/lab/school-record",
  ],
  G2: [
    "등급",
    "동일 등급제 두 학기 차이",
    "weighted_rank_v1",
    "/lab/school-record",
  ],
  G3: [
    "등급",
    "교과 평균과 해당 학기 평균 차이",
    "weighted_rank_v1",
    "/lab/school-record",
  ],
  G4: [
    "등급",
    "교과별 성적 차이 · 같은 학기 최고와 최저 교과 평균의 차이",
    "weighted_rank_v1",
    "/lab/school-record",
  ],
  G5: [
    "등급/학기",
    "학기당 평균 변화 · 같은 교과의 첫 기록과 최근 기록 차이를 경과 학기 수로 나눈 값",
    "weighted_rank_v1",
    "/lab/school-record",
  ],
  G6: [
    "등급",
    "성적 범위 · 같은 교과 세 학기 이상의 최고와 최저",
    "weighted_rank_v1",
    "/lab/school-record",
  ],
  G7: [
    "등급",
    "과목별 내신 반영 효과 · 한 등급 올랐을 때의 예상 변화",
    "weighted_rank_v1",
    "/lab/school-record",
  ],
  G8: [
    "등급",
    "동일 학기와 범위의 실제 평균과 목표 차이",
    "grade_goal_v1",
    "/lab/school-record",
  ],
  M1: [
    "등급",
    "공식 첫 채점 동일 영역과 등급 기준",
    "personal_learning_v2",
    "/lab/csat-mock",
  ],
  M2: [
    "점",
    "동일 영역·학년·만점의 원점수 범위",
    "personal_learning_v2",
    "/lab/csat-mock",
  ],
  M3: [
    "점",
    "배점별 만점에서 득점 제외",
    "personal_learning_v2",
    "/lab/csat-mock",
  ],
  M4: ["문항", "실제 미응답 수", "personal_learning_v2", "/lab/csat-mock"],
  M5: ["점", "5문항 구간별 감점", "personal_learning_v2", "/lab/csat-mock"],
  M6: [
    "%",
    "비교 가능한 시험의 첫 풀이에서 배점별 만점 대비 감점률",
    "repeated_loss_v1",
    "/lab/csat-mock",
  ],
  M7: [
    "문항",
    "같은 시험지와 채점 기준으로 다시 맞힌 문항",
    "personal_learning_v2",
    "/lab/csat-mock",
  ],
  M8: [
    "문항",
    "두 풀이 사이에 복습 후 다시 틀린 문제",
    "personal_learning_v2",
    "/lab/csat-mock",
  ],
  M9: [
    "문항",
    "근거가 확인된 문항만 분석해요",
    "m9_classified_v1",
    "/lab/csat-mock",
  ],
  E1: [
    "단계",
    "동일 문항과 평가 기준의 저장된 단계",
    "essay_history_v1",
    "/lab/essay/growth",
  ],
  E2: [
    "단계",
    "동일 문항과 평가 기준의 단계 차이",
    "essay_history_v1",
    "/lab/essay/growth",
  ],
  E3: [
    "%",
    "보완 사항 개선율 · 판단 가능한 항목 중 개선된 비율",
    "essay_history_v1",
    "/lab/essay/growth",
  ],
  E4: [
    "개",
    "최근 두 회차에 반복되는 보완점",
    "essay_history_v1",
    "/lab/essay/growth",
  ],
  E5: [
    "문항",
    "대학별 완료 시험과 문항 중복 제거",
    "essay_history_v1",
    "/lab/essay/growth",
  ],
  S1: [
    "ms",
    "한국 시간 기준으로 겹친 공부시간은 한 번만 계산",
    "study_execution_v1",
    "/study",
  ],
  S2: [
    "일",
    "최근 28일 중 공부 기록이 있는 날 수",
    "study_execution_v1",
    "/study",
  ],
  S3: [
    "일",
    "연속 공부일 · 오늘 또는 어제부터 최대 30일",
    "study_execution_v1",
    "/study",
  ],
  S4: [
    "ms",
    "과목별 공부시간 · 미분류와 겹친 시간 구분",
    "study_execution_v1",
    "/study",
  ],
  S5: [
    "%",
    "학습 계획 달성률 · 계획이 있는 완료 기록의 실제 시간과 계획 시간 비교",
    "study_execution_v1",
    "/study",
  ],
  S6: ["%", "일별 또는 주별 목표 대비 활동", "study_execution_v1", "/study"],
  X1: ["ms", "같은 과목명 최근 7일 활동", "personal_learning_v2", "/study"],
  X2: ["문항", "복습 기록", "personal_learning_v2", "/wrong-notes"],
  X3: [
    "개",
    "공식 조건이 확인된 관심 전형",
    "personal_learning_v2",
    "/lab/admissions",
  ],
  X4: [
    "등급",
    "내 성적과 직접 비교할 자료가 없어요",
    "personal_learning_v2",
    "/study",
  ],
} as const;
export type Metric = keyof typeof definitions;
export type Input = readonly [string, string | null];
export function observe(
  metric: Metric,
  value: number | null,
  period: string,
  inputs: Input[],
  opts: {
    samples?: number;
    partial?: boolean;
    comparison?: boolean;
    verifiedClassification?: boolean;
    reason?: string;
  } = {},
) {
  const [unit, basis, rule, action] = definitions[metric];
  const samples = opts.samples ?? inputs.length;
  if (
    !period.trim() ||
    !Number.isSafeInteger(samples) ||
    samples < 0 ||
    inputs.some(([id]) => !id.trim()) ||
    (value !== null && !Number.isFinite(value))
  )
    throw Error("Invalid observation");
  const blocked =
    metric === "X4" ||
    (metric === "M9" &&
      (!opts.verifiedClassification || inputs.some(([, rev]) => !rev?.trim())));
  const result =
    blocked || !inputs.length || !samples || (opts.comparison && samples < 2)
      ? null
      : value;
  const comparable = !!opts.comparison && result !== null;
  return {
    metric,
    value: result,
    unit,
    period,
    samples,
    state: blocked
      ? "withheld"
      : result === null
        ? "insufficient"
        : opts.partial
          ? "partial"
          : "available",
    basis,
    sources: inputs.map((r) => r[0]),
    revisions: inputs.map((r) => r[1]),
    rule,
    action: blocked ? null : action,
    comparable,
    reason: comparable
      ? null
      : blocked
        ? basis
        : (opts.reason ?? (result === null ? "기록 부족" : "조회 범위 집계")),
  };
}
