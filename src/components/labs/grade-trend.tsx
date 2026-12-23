"use client";
import { useState } from "react";
export function GradeTrend({
  periods: observed,
  means: grades,
  max,
}: {
  periods: number[];
  means: (number | null)[];
  max: number;
}) {
  const [choice, pick] = useState<number>();
  // A missing semester is a gap in the plot, never an extra observation.
  const periods: number[] = [];
  const means: (number | null)[] = [];
  observed.forEach((t, i) => {
    if (i > 0 && t - observed[i - 1] > 1) {
      periods.push(t - 1);
      means.push(null);
    }
    periods.push(t);
    means.push(grades[i]);
  });
  const selected =
    choice !== undefined && periods.includes(choice)
      ? periods.indexOf(choice)
      : periods.length - 1;
  if (selected < 0) return null;
  const x = (i: number) => (100 * (i + 0.5)) / periods.length;
  const y = (v: number) => 20 + ((v - 1) * 100) / (max - 1);
  const label = (t: number) =>
    Math.floor((t - 1) / 2) + "년 " + (((t - 1) % 2) + 1) + "학기";
  const score = (i: number) =>
    means[i] == null ? "기록 없음" : means[i]!.toFixed(2) + "등급";
  return (
    <div className="grade-trend">
      <strong aria-live="polite">
        {label(periods[selected])} · {score(selected)}
      </strong>
      <div className="grade-scroll">
        <div className="grade-plot" style={{ minWidth: periods.length * 76 }}>
          <svg
            aria-hidden="true"
            viewBox="0 0 100 140"
            preserveAspectRatio="none"
          >
            {[20, 70, 120].map((h) => (
              <line key={h} x1="0" y1={h} x2="100" y2={h} stroke="#cad6e4" />
            ))}
            {means.map((v, i) =>
              v != null &&
              means[i - 1] != null &&
              periods[i] - periods[i - 1] === 1 ? (
                <line
                  key={i}
                  x1={x(i - 1)}
                  y1={y(means[i - 1]!)}
                  x2={x(i)}
                  y2={y(v)}
                  vectorEffect="non-scaling-stroke"
                  stroke="var(--analysis-selected)"
                  strokeWidth={3}
                />
              ) : null,
            )}
          </svg>
          {periods.map((t, i) => (
            <button
              type="button"
              aria-pressed={selected === i}
              aria-label={label(t) + " " + score(i)}
              onClick={() => pick(t)}
              key={i}
            >
              {means[i] != null ? <i style={{ top: y(means[i]!) }} /> : null}
              {means[i] == null ? "기록 없음" : label(t)}
            </button>
          ))}
        </div>
      </div>
      <p>
        그래프 위쪽일수록 등급 숫자가 작고 성적이 좋아요. 기록이 없는 학기는
        선으로 잇지 않아요.
      </p>
    </div>
  );
}
