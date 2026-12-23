import {
  useState,
  useEffect,
  useCallback,
  useRef,
  type FormEvent,
} from "react";
import { observe } from "@/lib/my/analysis-evidence";
import type { API } from "./core";
import { Pdf } from "./exam-pdf";
import "./topic-practice.css";

type Question = {
  question_id: string;
  number: number;
  verified: boolean;
  title: string;
  subject: string;
  variant: string;
  exam_id: string;
  exam_subject_id: string;
  answer_key_version_id: string;
  curriculum: string;
  domain?: string;
  unit?: string;
  item_type?: string;
  concepts?: string[];
  answer_type: "numeric" | "multiple_choice";
  paper_id: string;
  paper_sha256: string;
  paper_page?: number;
  solution_id: string;
  solution_sha256: string;
  solution_page?: number;
  source: string;
};
type Event = { at: string; correct: boolean; related: boolean };
type Item = Question & {
  current: boolean | null;
  related: (Question & { fresh: boolean })[];
  practice: Event[];
};
type Axis = "영역" | "단원" | "유형";
type Group = {
  axis: Axis;
  label: string;
  accuracy: number;
  wrong_rate: number;
  n: number;
  tests: number;
  loss: number;
  misses: number;
  blanks: number;
  wrong_tests: number;
  trend: { at: string; accuracy: number; ids: string[]; n: number }[];
};
type Topics = {
  state: "ready";
  curriculum: string;
  revision: string;
  subject: string;
  tests: number;
  total: number;
  covered: number;
  coverage: number;
  groups: Group[];
  items: Item[];
};
type Grade = {
  state: "graded";
  answer: number;
  accepted: number[];
  correct: boolean;
  related: boolean;
  at: string;
};
type Context = { api: API; attempt: string };
const date = (timestamp: string) =>
  new Date(Date.parse(timestamp) + 9 * 3600000).toISOString().slice(0, 10);
const pinOk = (id: string, hash: string) => !!id && /^[a-f0-9]{64}$/.test(hash);
function verified(data: Topics, q: Question) {
  return (
    q.verified === true &&
    q.subject === data.subject &&
    q.curriculum === data.curriculum &&
    q.question_id &&
    q.exam_id &&
    q.exam_subject_id &&
    q.number > 0 &&
    ["numeric", "multiple_choice"].includes(q.answer_type) &&
    pinOk(q.paper_id, q.paper_sha256) &&
    pinOk(q.solution_id, q.solution_sha256)
  );
}
function available(data: Topics | { state: string }): data is Topics {
  if (data.state !== "ready" || !("groups" in data)) return false;
  return (
    !!data.revision?.trim() &&
    data.covered > 0 &&
    data.total >= data.covered &&
    data.items.length > 0 &&
    data.items.every((q) => verified(data, q)) &&
    data.groups.length > 0 &&
    data.groups.every(
      (g) =>
        g.trend.length > 0 &&
        g.trend.every(
          (t) =>
            Number.isFinite(Date.parse(t.at)) &&
            t.ids.every((id) => data.items.some((q) => q.question_id === id)),
        ),
    )
  );
}
function stamp(group: Group) {
  return group.axis + "·" + group.label;
}
export function TopicPractice({ api, attempt }: Context) {
  const [data, set] = useState<Topics>();
  const [failure, fail] = useState(false);
  const [refresh, reload] = useState(0);
  useEffect(() => {
    let active = true;
    api
      .rpc<Topics | { state: string }>("app96_m9", {
        p_owner: api.owner,
        p_attempt: attempt,
      })
      .then((payload) => {
        if (!active) return;
        set(available(payload) ? payload : undefined);
        fail(false);
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [api, attempt, refresh]);
  if (!data && !failure) return null;
  return (
    <article className="m9">
      {failure && (
        <p role="alert">
          분류와 연습 기록을 새로 불러오지 못했어요.{" "}
          <button onClick={() => reload((n) => n + 1)}>다시 불러오기</button>
        </p>
      )}
      {data && (
        <Analysis
          key={data.revision}
          data={data}
          api={api}
          attempt={attempt}
          refresh={() => reload((n) => n + 1)}
        />
      )}
    </article>
  );
}
function Analysis({
  api,
  attempt,
  data,
  refresh,
}: Context & { data: Topics; refresh: () => void }) {
  const [selection, choose] = useState("");
  const [question, open] = useState("");
  const [task, start] = useState<{ origin: string; target: Question }>();
  const byId = new Map(data.items.map((i) => [i.question_id, i]));
  const missed = data.items.filter((i) => i.current === false);
  const group =
    data.groups.find((g) => stamp(g) === selection) ??
    data.groups.find((g) => g.axis === "단원" && g.label === missed[0]?.unit) ??
    data.groups[0];
  const ids = new Set(group.trend.flatMap((t) => t.ids));
  const item =
    byId.get(question) ??
    missed.find((q) => ids.has(q.question_id)) ??
    byId.get(group.trend[0].ids[0]);
  const stats = observe(
    "M9",
    data.covered,
    "시험별 첫 응시",
    [[attempt, data.revision]],
    {
      samples: data.covered,
      partial: data.covered < data.total,
      verifiedClassification: true,
    },
  );
  if (!item || stats.value === null) return null;
  const pick = (id: string) => {
    open(id);
    start(undefined);
  };
  const axes = (["단원", "영역", "유형"] as const).filter((name) =>
    data.groups.some((g) => g.axis === name),
  );
  const axisGroups = data.groups.filter((g) => g.axis === group.axis);
  return (
    <>
      <h2>단원·영역·유형별 분석</h2>
      <p>
        {data.subject} · {data.curriculum} 교육과정 · 시험별 첫 응시{" "}
        {data.tests}회<br />
        분류한 문항 {stats.value}/{data.total}개 ({data.coverage}%)
      </p>
      <div className="bar">
        {axes.map((name) => (
          <button
            key={name}
            aria-pressed={group.axis === name}
            onClick={() => {
              choose(stamp(data.groups.find((g) => g.axis === name)!));
              pick("");
            }}
          >
            {name}별
          </button>
        ))}
      </div>
      <div className="pair">
        <section>
          <h3>{group.axis}별 정답률</h3>
          {axisGroups.map((g) => (
            <button
              key={g.label}
              aria-pressed={g === group}
              className="m9-range"
              onClick={() => {
                choose(stamp(g));
                pick("");
              }}
            >
              <span>
                {g === group ? "✓ " : ""}
                {g.label} · {g.n}문항
              </span>
              <b>{g.accuracy}%</b>
              <span className="analysis-meter" aria-hidden>
                <i style={{ width: g.accuracy + "%" }} />
              </span>
              {g.axis === "유형" && (
                <span className="m9-heat">
                  <i
                    aria-hidden
                    style={{
                      backgroundColor:
                        "color-mix(in srgb, var(--analysis-loss) " +
                        g.wrong_rate +
                        "%, white)",
                    }}
                  />
                  오답률 {g.wrong_rate}%
                </span>
              )}
            </button>
          ))}
        </section>
        <section aria-live="polite">
          <h3>
            {group.label} · 정답률 {group.accuracy}%
          </h3>
          <p>
            오답 {group.misses}문항 ({group.wrong_rate}%) · 미응답{" "}
            {group.blanks}문항 · 감점 {group.loss}점<br />
            {group.tests}개 시험 중 {group.wrong_tests}개에서 오답
          </p>
          <p>
            정답률과 오답률은 분류된 전체 문항 기준이에요. 미응답은 오답 수에서
            빼요.{" "}
            {group.tests < 3 || group.n < 10
              ? "기록이 적어 이번 결과만 확인해 주세요."
              : ""}
          </p>
          <h3>시험별 정답률과 문항</h3>
          {group.trend.map((t, i) => (
            <div key={i}>
              <strong>
                {date(t.at)} · {t.n}문항 · {t.accuracy}%
              </strong>
              <div className="analysis-meter" aria-hidden>
                <i style={{ width: t.accuracy + "%" }} />
              </div>
              <div className="bar">
                {t.ids.map((id) => (
                  <button
                    key={id}
                    aria-pressed={id === item.question_id}
                    onClick={() => pick(id)}
                  >
                    {byId.get(id)!.number}번
                  </button>
                ))}
              </div>
            </div>
          ))}
        </section>
      </div>
      {missed.length > 0 && (
        <div className="bar">
          <b>이번 오답·미응답</b>
          {missed.map((q) => (
            <button
              key={q.question_id}
              aria-pressed={q === item}
              onClick={() => {
                const matched = data.groups.find(
                  (g) =>
                    g.axis === group.axis &&
                    g.trend.some((t) => t.ids.includes(q.question_id)),
                );
                if (matched) choose(stamp(matched));
                pick(q.question_id);
              }}
            >
              {q.number}번
            </button>
          ))}
        </div>
      )}
      <section className="m9-item">
        <h3>
          {item.title} · {item.number}번{" "}
          {item.current === null
            ? ""
            : item.current
              ? "· 정답"
              : "· 오답 또는 미응답"}
        </h3>
        <p>
          {[item.unit, item.item_type, ...(item.concepts ?? [])]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <div className="bar">
          <button
            onClick={() => start({ origin: item.question_id, target: item })}
          >
            {item.current === false
              ? "틀린 문제 다시 풀기"
              : "문제와 해설 보기"}
          </button>
        </div>
        {item.current === false &&
          item.related
            .filter(
              (q) =>
                verified(data, q) &&
                q.answer_key_version_id !== item.answer_key_version_id &&
                q.unit &&
                q.unit === item.unit &&
                q.item_type &&
                q.item_type === item.item_type &&
                q.concepts?.some((c) => item.concepts?.includes(c)),
            )
            .map((q) => (
              <div key={q.question_id} className="m9-related">
                <p>
                  {q.title} · {q.number}번<br />
                  같은 단원·유형에서{" "}
                  {q.concepts
                    ?.filter((c) => item.concepts?.includes(c))
                    .join(", ")}{" "}
                  개념을 연습해요. {q.fresh ? "아직 풀지 않은 문제예요." : ""}
                </p>
                <button
                  onClick={() => start({ origin: item.question_id, target: q })}
                >
                  연계 문제 더 풀기
                </button>
              </div>
            ))}
        {task && task.origin === item.question_id && (
          <Practice
            key={[task.target.question_id, task.target.paper_sha256].join(":")}
            api={api}
            attempt={attempt}
            origin={item}
            target={task.target}
            revision={data.revision}
            refresh={refresh}
          />
        )}
        {item.practice.length > 0 && (
          <section>
            <h3>연습 기록</h3>
            <p>모의고사 점수와 별도로 기록해요.</p>
            {[false, true].map((related) => {
              const events = item.practice.filter((e) => e.related === related);
              return (
                events.length > 0 && (
                  <details key={String(related)}>
                    <summary>
                      {related ? "연계 문제" : "다시 풀기"} · {events.length}회
                      중 {events.filter((e) => e.correct).length}회 정답 · 최근{" "}
                      {events.at(-1)!.correct ? "정답" : "오답"}
                    </summary>
                    <ol>
                      {events.map((e, i) => (
                        <li key={i}>
                          {date(e.at)} · {e.correct ? "정답" : "오답"}
                        </li>
                      ))}
                    </ol>
                  </details>
                )
              );
            })}
          </section>
        )}
      </section>
    </>
  );
}

function Practice({
  api,
  attempt,
  origin,
  target: q,
  revision,
  refresh,
}: Context & {
  origin: Item;
  target: Question;
  revision: string;
  refresh: () => void;
}) {
  const [view, show] = useState<"paper" | "solution">("paper");
  const [verifiedPaper, verify] = useState(false);
  const ready = useCallback(() => verify(true), []);
  const [answer, edit] = useState("");
  const [grade, set] = useState<Grade>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  const request = useRef<{ answer: number; id: string } | undefined>(undefined);
  const numeric = q.answer_type === "numeric";
  const valid = numeric ? /^\d{1,3}$/.test(answer) : /^[1-5]$/.test(answer);
  const related = q.question_id !== origin.question_id;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid || busy || grade || !verifiedPaper || origin.current !== false)
      return;
    wait(true);
    fail(false);
    try {
      if (request.current?.answer !== Number(answer))
        request.current = { answer: Number(answer), id: crypto.randomUUID() };
      const result = await api.rpc<Grade>("app96_m9", {
        p_owner: api.owner,
        p_attempt: attempt,
        p_origin: origin.question_id,
        p_question: q.question_id,
        p_answer: request.current.answer,
        p_request: request.current.id,
        p_revision: revision,
      });
      if (
        result.state !== "graded" ||
        result.answer !== Number(answer) ||
        result.related !== related ||
        !result.accepted?.length ||
        result.accepted.includes(result.answer) !== result.correct
      )
        throw Error();
      set(result);
      request.current = undefined;
      refresh();
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }
  const page = view === "solution" ? q.solution_page : q.paper_page;
  return (
    <section className="m9-task">
      <h3>
        {related
          ? "연계 문제"
          : origin.current === false
            ? "다시 풀기"
            : "문항 확인"}{" "}
        · {q.title} · {q.subject} {q.variant}
      </h3>
      <p>
        {view === "paper" ? "문제지" : "해설"} {page ? page + "쪽" : "전체"} ·{" "}
        {q.number}번 · 공통 지문과 자료를 함께 확인하세요.
      </p>
      {/^https:\/\/(?:www\.)?legendstudy\.com\//.test(q.source) && (
        <a href={q.source} target="_blank" rel="noreferrer">
          기출 출처 보기
        </a>
      )}
      {(grade || origin.current !== false) && (
        <div className="bar">
          {(["paper", "solution"] as const).map((name) => (
            <button
              key={name}
              aria-pressed={view === name}
              onClick={() => show(name)}
            >
              {name === "paper" ? "문제지" : "정답과 해설"}
            </button>
          ))}
        </div>
      )}
      <Pdf
        key={view}
        api={api}
        exam={q.exam_id}
        subject={q.exam_subject_id}
        explanation={view === "solution"}
        pin={{
          id: view === "paper" ? q.paper_id : q.solution_id,
          digest: view === "paper" ? q.paper_sha256 : q.solution_sha256,
          page: page ?? 1,
          question: q.question_id,
        }}
        onVerified={view === "paper" ? ready : undefined}
      />
      {origin.current === false &&
        (!grade ? (
          <form onSubmit={submit}>
            <fieldset disabled={busy || !verifiedPaper}>
              <legend>{q.number}번 내 답</legend>
              {numeric ? (
                <input
                  inputMode="numeric"
                  aria-label="단답형 답안"
                  placeholder="0~999"
                  value={answer}
                  onChange={(e) => {
                    if (/^\d{0,3}$/.test(e.target.value)) edit(e.target.value);
                  }}
                />
              ) : (
                <div className="bar">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      type="button"
                      aria-pressed={answer === String(n)}
                      key={n}
                      onClick={() => edit(String(n))}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              )}
              <button type="submit" className="primary" disabled={!valid}>
                {busy ? "채점 중…" : "연습 채점하기"}
              </button>
            </fieldset>
            {error && (
              <p role="alert">
                채점 결과를 확인하지 못했어요. 같은 답으로 다시 시도해 주세요.
              </p>
            )}
          </form>
        ) : (
          <div role="status">
            <p>
              <b>{grade.correct ? "정답이에요" : "오답이에요"}</b> · 내 답{" "}
              {grade.answer} · 정답 {grade.accepted.join(", ")}
            </p>
            <button
              onClick={() => {
                set(undefined);
                edit("");
                show("paper");
              }}
            >
              다시 연습하기
            </button>
          </div>
        ))}
    </section>
  );
}
