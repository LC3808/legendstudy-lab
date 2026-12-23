import { logAnalytics } from "@/lib/analytics/client";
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

const actions = { A: "start", B: "start_b", C: "start_c" } as const;
type Tier = keyof typeof actions;
function purpose(row: { purpose?: string }) {
  return (
    row.purpose
      ?.trim()
      .replace("같은 분야 다른 독해 연습", "같은 분야의 다른 유형 연습") ||
    "같은 유형 더 풀기"
  );
}

type Question = {
  answer?: number;
  correct?: boolean;
  accepted?: number[];
  tier?: Tier;
  purpose?: string;
  paper_subject_id?: string;
  solution_subject_id?: string;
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
  fields?: string[];
  genres?: string[];
  passage_group?: string;
  passage_page?: number;
  paper_box?: number[];
  solution_box?: number[];
  playable?: boolean;
  requires_audio?: boolean;
  reason?: string;
  fresh?: boolean;
};
type Event = { at: string; correct: boolean; related: boolean };
type Item = Question & {
  current: boolean | null;
  related: (Question & { fresh: boolean })[];
  alternatives?: Partial<Record<"B" | "C", Question[]>>;
  practice: Event[];
};
type Growth = {
  related: boolean;
  n: number;
  hits: number;
  accuracy: number;
  loss: number;
  recent: boolean[];
  repeated: string[];
  untried: string[];
};
type Series = {
  tier?: Tier;
  purpose?: string;
  id: string;
  origin: string;
  questions: Question[];
  done: number;
  hits: number;
  loss: number;
};
type Task = { origin: string; target: Question; series?: Series };
type Axis = string;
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
  growth?: Growth[];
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
  overall?: { n: number; hits: number; accuracy: number };
  groups: Group[];
  items: Item[];
  sets?: Series[];
  growth?: Growth[];
};
type Grade = {
  state: "graded";
  answer: number;
  accepted: number[];
  set?: Series;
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
    !q.variant?.includes("짝수형") &&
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
function features(q: Question) {
  return [
    ...new Set(
      [
        ...(q.fields ?? []),
        ...(q.genres ?? []),
        q.unit,
        q.item_type,
        ...(q.concepts ?? []),
      ].filter(Boolean),
    ),
  ].join(" · ");
}
function canPractice(q: Question) {
  return (
    q.playable !== false &&
    !q.requires_audio &&
    !(q.subject === "영어" && q.domain?.includes("듣기"))
  );
}
function linked(data: Topics, item: Item, q: Question, tier: Tier) {
  if ((q.tier ?? "A") !== tier) return false;
  if (
    tier !== "A" &&
    (!q.purpose?.trim() || !q.reason?.trim() || q.exam_id === item.exam_id)
  )
    return false;
  return (
    verified(data, q) &&
    canPractice(item) &&
    canPractice(q) &&
    !!q.answer_key_version_id &&
    q.answer_key_version_id !== item.answer_key_version_id &&
    q.question_id !== item.question_id &&
    !!q.item_type &&
    (tier !== "A" || q.item_type === item.item_type) &&
    (!!q.reason?.trim() ||
      (!!q.unit &&
        q.unit === item.unit &&
        q.concepts?.some((c) => item.concepts?.includes(c))))
  );
}

function options(data: Topics, item: Item) {
  const seen = new Set<string>();
  return (["A", "B", "C"] as const).flatMap((tier) => {
    const source =
      tier === "A" ? item.related : (item.alternatives?.[tier] ?? []);
    const questions = source
      .filter((q) => {
        if (!linked(data, item, q, tier) || seen.has(q.question_id))
          return false;
        seen.add(q.question_id);
        return true;
      })
      .slice(0, 5);
    return questions.length ? [{ tier, questions }] : [];
  });
}

function validSet(data: Topics, origin: Item, set: Series) {
  const tier = set.tier ?? "A";
  return (
    Object.hasOwn(actions, tier) &&
    !!set.id &&
    set.origin === origin.question_id &&
    [3, 5].includes(set.questions.length) &&
    Number.isInteger(set.done) &&
    set.done >= 0 &&
    set.done <= set.questions.length &&
    Number.isInteger(set.hits) &&
    set.hits >= 0 &&
    set.hits <= set.done &&
    new Set(set.questions.map((q) => q.question_id)).size ===
      set.questions.length &&
    set.questions.every(
      (q) =>
        linked(data, origin, q, tier) &&
        (tier === "A" || q.purpose === set.purpose),
    )
  );
}

function GrowthSummary({ rows, label }: { rows?: Growth[]; label: string }) {
  if (!rows?.some((r) => r.n > 0 || r.untried?.length)) return null;
  return (
    <details className="m9-growth">
      <summary>{label} 연습 결과</summary>
      {rows.map((row) => (
        <div key={String(row.related)}>
          <strong>{row.related ? "연계 문제" : "다시 풀기"}</strong>
          {row.n > 0 && (
            <>
              <p>
                {row.n}문항 중 정답 {row.hits}문항 · 오답 {row.n - row.hits}문항 ·
                정답률 {row.accuracy}% · 감점 {row.loss}점
              </p>
              <p>최근 {row.recent.length}문항 · 이전부터 순서대로</p>
              <ol className="m9-history">
                {row.recent.map((hit, i) => (
                  <li key={i} data-hit={hit}>
                    {hit ? "○ 정답" : "× 오답"}
                  </li>
                ))}
              </ol>
              {!!row.repeated?.length && (
                <p>여러 번 틀린 내용 · {row.repeated.join(", ")}</p>
              )}
            </>
          )}
          {!!row.untried?.length && (
            <p>아직 연습하지 않은 유형 · {row.untried.join(", ")}</p>
          )}
        </div>
      ))}
      <p>
        모의고사 성적과 따로 기록해요. 문항과 난이도가 달라 실력 변화로 단정하기
        어려워요.
      </p>
    </details>
  );
}

function note(
  api: API,
  attempt: string,
  revision: string,
  action: "select" | "open" | "solution",
  origin: string,
  q: string,
  series?: string,
) {
  void api
    .rpc("app96_m9_session", {
      p_owner: api.owner,
      p_attempt: attempt,
      p_revision: revision,
      p_origin: origin,
      p_question: q,
      p_action: action,
      p_request: crypto.randomUUID(),
      ...(series ? { p_set: series } : {}),
    })
    .catch(() => {});
}

export function TopicPractice({ api, attempt }: Context) {
  return (
    <TopicPanel key={api.owner + ":" + attempt} api={api} attempt={attempt} />
  );
}

function TopicPanel({ api, attempt }: Context) {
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
  const axesViewed = useRef(new Set<string>());
  const [selection, choose] = useState("");
  const [question, open] = useState("");
  const [task, start] = useState<Task>();
  const [expanded, expand] = useState("");
  const [result, complete] = useState<Series>();
  const [preferred, prefer] = useState<Tier>("A");
  const summary = useRef<HTMLDivElement>(null);
  const itemPanel = useRef<HTMLElement>(null);
  const focus = useRef<"summary" | "item" | null>(null);
  useEffect(() => {
    if (task || result || !focus.current) return;
    if (focus.current === "summary") {
      const details = summary.current?.querySelector("details");
      if (details) details.open = true;
      summary.current?.focus();
    } else itemPanel.current?.focus();
    focus.current = null;
  }, [task, result]);
  const [memory] = useState(() => new Map<string, Uint8Array>());
  const byId = new Map(data.items.map((i) => [i.question_id, i]));
  const missed = data.items.filter((i) => i.current === false);
  const axes = new Set(data.groups.map((g) => g.axis));
  const preferredAxes =
    data.subject === "국어"
      ? ["영역", "분야", "갈래", "유형"]
      : data.subject === "영어"
        ? ["유형", "영역", "분야"]
        : data.subject === "한국사"
          ? ["시대", "주제", "유형"]
          : ["단원", "개념", "유형"];
  const basics = preferredAxes.filter((name) => axes.has(name));
  if (!basics.length) basics.push(data.groups[0].axis);
  const extras = [...axes].filter((name) => !basics.includes(name));
  const fields = new Set(
    data.groups.filter((g) => g.axis === "분야").map((g) => g.label),
  );
  const title = (g: Group) => {
    if (g.axis !== "교차") return g.label;
    const parts = g.label.split(" × ");
    if (
      parts.length === 2 &&
      fields.has(parts[0]) &&
      ["국어", "영어"].includes(data.subject)
    )
      parts[0] += " 지문";
    return [...new Set(parts)].join(" · ");
  };
  const group =
    data.groups.find((g) => stamp(g) === selection) ??
    data.groups.find(
      (g) =>
        g.axis === basics[0] &&
        g.trend.some((t) => t.ids.includes(missed[0]?.question_id)),
    ) ??
    data.groups.find((g) => g.axis === basics[0]) ??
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
  const chooseAxis = (name: string) => {
    if (name !== group.axis && !axesViewed.current.has(name)) {
      axesViewed.current.add(name);
      logAnalytics("m9_analysis_detail");
    }
    choose(stamp(data.groups.find((g) => g.axis === name)!));
    pick("");
  };
  const ongoing = (data.sets ?? []).filter(
    (s) =>
      s.done < s.questions.length && missed.some((o) => validSet(data, o, s)),
  );
  function practice(source: Item, q: Question, series?: Series) {
    if (source.question_id !== q.question_id)
      note(
        api,
        attempt,
        data.revision,
        "select",
        source.question_id,
        q.question_id,
        series?.id,
      );
    start({ origin: source.question_id, target: q, series });
  }
  const label = (name: string) =>
    name === "교차"
      ? "세부 분석"
      : name === "분야" && data.subject === "영어"
        ? "지문 분야별"
        : name + "별";
  const axisGroups = data.groups.filter((g) => g.axis === group.axis);
  const ranked = axisGroups
    .filter((g) => g.tests >= 3 && g.n >= 10)
    .sort((a, b) => a.accuracy - b.accuracy);
  const comparable = ranked.length >= 2;
  const strong =
    comparable && ranked.at(-1)!.accuracy >= 90 ? ranked.at(-1) : undefined;
  const weak = comparable
    ? ranked.find((g) => g.accuracy < 70 && g.wrong_tests >= 2)
    : undefined;
  const extremes = [...axisGroups.slice(0, 2), ...axisGroups.slice(-2)];
  const summarized = axisGroups.length > 4 && expanded !== group.axis && extremes.includes(group);
  const visibleGroups = summarized ? extremes : axisGroups;
  function back(to: "summary" | "item", tier: Tier = "A") {
    focus.current = to;
    start(undefined);
    complete(undefined);
    prefer(tier);
    refresh();
  }
  if (task && task.origin === item.question_id)
    return (
      <>
        <Practice
          key={[
            task.target.question_id,
            task.target.paper_sha256,
            task.series?.id,
            result?.id,
          ].join(":")}
          series={task.series}
          memory={memory}
          next={(s) => practice(item, s.questions[s.done], s)}
          review={!!result}
          finish={(s) => {
            complete(s);
            start(undefined);
          }}
          api={api}
          attempt={attempt}
          origin={item}
          target={task.target}
          revision={data.revision}
          refresh={refresh}
        />
        <button onClick={() => (result ? start(undefined) : back("item"))}>
          {result ? "연습 결과로 돌아가기" : "문제 선택으로 돌아가기"}
        </button>
      </>
    );
  if (result && result.origin === item.question_id)
    return (
      <SetResult
        series={result}
        review={(q) =>
          start({ origin: item.question_id, target: q, series: result })
        }
        choices={options(data, item)}
        choose={(tier) => back("item", tier)}
        finish={() => back("summary")}
      />
    );
  return (
    <>
      <h2>문항별 학습 분석</h2>
      <p>
        {data.subject} · {data.curriculum} 교육과정 · 시험별 첫 응시{" "}
        {data.tests}회
      </p>
      <div className="m9-overview">
        <span>
          분석 대상 문항{" "}
          <b>
            {stats.value}/{data.total}개
          </b>
        </span>
        {data.overall && data.overall.n > 0 && (
          <span>
            전체 정답률 <b>{data.overall.accuracy}%</b> · {data.overall.n}문항
            중 {data.overall.hits}문항 정답
          </span>
        )}
      </div>
      <details className="m9-criteria">
        <summary>전체 분석 기준</summary>
        <p>
          분석 대상은 전체 문항의 {data.coverage}%예요. 여러 개념이 있는 문항은
          각 분류에서 한 번씩 세고 전체에서는 한 번만 세요. 미응답은 정답률과
          오답률의 분모에 포함하고 오답 수에서는 빼요.
        </p>
        <p>
          시험 3회 이상, 문항 10개 이상인 같은 기준의 항목이 두 개 이상일 때
          비교해요. 정답률이 90% 이상이면 강점 후보예요. 70% 미만이고 두 번
          이상의 시험에서 틀렸을 때만 보완할 영역으로 안내해요.
        </p>
      </details>
      <div tabIndex={-1} ref={summary}>
        <GrowthSummary label="전체" rows={data.growth} />
      </div>
      {!!ongoing.length && (
        <div className="bar">
          {ongoing.map((s) => (
            <button
              key={s.id}
              onClick={() => {
                logAnalytics("m9_resume");
                const source = byId.get(s.origin)!;
                open(source.question_id);
                practice(source, s.questions[s.done], s);
              }}
            >
              {byId.get(s.origin)!.number}번 연계 · {s.done}/
              {s.questions.length} 이어 풀기 · {purpose(s)}
            </button>
          ))}
        </div>
      )}
      <div className="bar">
        {basics.map((name) => (
          <button
            key={name}
            aria-pressed={group.axis === name}
            onClick={() => chooseAxis(name)}
          >
            {label(name)}
          </button>
        ))}
        {extras.length > 0 && (
          <select
            aria-label="세부 분석"
            value={extras.includes(group.axis) ? group.axis : ""}
            onChange={(e) => chooseAxis(e.target.value)}
          >
            <option value="" disabled>
              더 보기
            </option>
            {extras.map((name) => (
              <option value={name} key={name}>
                {label(name)}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="m9-insights" aria-live="polite">
        {[strong, weak].map(
          (g, i) =>
            g && (
              <button
                key={i}
                onClick={() => {
                  choose(stamp(g));
                  pick("");
                }}
              >
                <b>{i === 0 ? "강점" : "보완할 영역"}</b> {title(g)} ·{" "}
                {g.accuracy}% ({g.n}문항)
              </button>
            ),
        )}
        {!weak && (
          <p>
            {!comparable
              ? "기록이 더 쌓이면 강점과 보완할 영역을 알려 드려요."
              : ranked.every((g) => g.accuracy >= 90)
                ? ranked.length === axisGroups.length
                  ? "안정적인 학습 상태예요."
                  : "비교 가능한 항목은 안정적이에요. 기록이 적은 항목은 판단을 보류해요."
                : "현재 뚜렷한 취약점이 없어요."}
          </p>
        )}
      </div>
      <div className="pair">
        <section>
          <h3>{label(group.axis)} 정답률</h3>
          {summarized && <p>주요 항목 · 정답률이 낮은 2개와 높은 2개를 보여 드려요.</p>}
          {visibleGroups.map((g, i) => (
            <button
              key={g.label}
              aria-pressed={g === group}
              className="m9-range"
              data-upper={summarized && i === 2}
              data-small={g.n < 10 || g.tests < 3}
              onClick={() => {
                choose(stamp(g));
                pick("");
              }}
            >
              <span>
                {g === group ? "✓ " : ""}
                {title(g)} · {g.n}문항
                {(g.n < 10 || g.tests < 3) && " · 표본 적음"}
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
          {(visibleGroups.length < axisGroups.length ||
            expanded === group.axis) && (
            <button
              aria-expanded={expanded === group.axis}
              onClick={() => expand(expanded === group.axis ? "" : group.axis)}
            >
              {expanded === group.axis
                ? "접기"
                : label(group.axis) + " " + axisGroups.length + "개 보기"}
            </button>
          )}
        </section>
        <section aria-live="polite">
          <h3>
            {title(group)} · 정답률 {group.accuracy}%
          </h3>
          <p>
            오답 {group.misses}문항 ({group.wrong_rate}%) · 미응답{" "}
            {group.blanks}문항 · 감점 {group.loss}점<br />
            {group.tests}개 시험 중 {group.wrong_tests}개에서 오답
          </p>
          <div className="bar">
            {missed
              .filter((q) => ids.has(q.question_id))
              .map((q) => (
                <button
                  key={q.question_id}
                  onClick={() => {
                    pick(q.question_id);
                    itemPanel.current?.focus();
                  }}
                >
                  오답·미응답 {q.number}번 확인
                </button>
              ))}
          </div>
          <GrowthSummary label={title(group)} rows={group.growth} />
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
      <section className="m9-item" ref={itemPanel} tabIndex={-1}>
        <h3>
          {item.title} · {item.number}번{" "}
          {item.current === null
            ? ""
            : item.current
              ? "· 정답"
              : "· 오답 또는 미응답"}
        </h3>
        <p>{features(item)}</p>
        {canPractice(item) ? (
          <div className="bar">
            <button
              onClick={() => start({ origin: item.question_id, target: item })}
            >
              {item.current === false
                ? "틀린 문제 다시 풀기"
                : "문제와 해설 보기"}
            </button>
          </div>
        ) : item.subject === "영어" && item.domain === "듣기" ? (
          <p>
            듣기 문항은 분석에만 포함돼요. 아직 음원을 재생하거나 다시 풀 수
            없어요.
          </p>
        ) : (
          <p>
            이 문제에 필요한 자료를 확인하고 있어요. 아직 연습을 시작할 수
            없어요.
          </p>
        )}
        {item.current === false && canPractice(item) && (
          <SetActions
            key={item.question_id}
            api={api}
            data={data}
            attempt={attempt}
            origin={item}
            preferred={preferred}
            completed={complete}
            single={(q) => practice(item, q)}
            refresh={refresh}
            launch={(s) => practice(item, s.questions[s.done], s)}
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

function SetActions({
  api,
  attempt,
  origin,
  preferred,
  completed,
  single,
  data,
  launch,
  refresh,
}: Context & {
  origin: Item;
  preferred: Tier;
  completed: (s: Series) => void;
  single: (q: Question) => void;
  data: Topics;
  launch: (s: Series) => void;
  refresh: () => void;
}) {
  const [error, fail] = useState(false),
    [busy, wait] = useState(false);
  const [selection, choose] = useState<Tier>(preferred);
  const requests = useRef(new Map<string, string>());
  const choices = options(data, origin);
  const selected = choices.find((c) => c.tier === selection) ?? choices[0];
  const tier = selected?.tier;
  const suggestions = selected?.questions ?? [];
  const count = suggestions.length;
  const sets = (data.sets ?? []).filter((s) => validSet(data, origin, s));
  async function begin(size: number) {
    if (!tier || busy || count < size) return;
    wait(true);
    fail(false);
    try {
      const key = tier + size;
      const id = requests.current.get(key) ?? crypto.randomUUID();
      requests.current.set(key, id);
      const s = await api.rpc<Series>("app96_m9_session", {
        p_owner: api.owner,
        p_attempt: attempt,
        p_revision: data.revision,
        p_origin: origin.question_id,
        p_action: actions[tier],
        p_request: id,
        p_size: size,
      });
      if (
        !validSet(data, origin, s) ||
        (s.tier ?? "A") !== tier ||
        s.questions.length !== size ||
        s.done >= size
      )
        throw Error();
      requests.current.delete(key);
      launch(s);
      refresh();
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {count > 0 && (
        <>
          <strong>연습 목적</strong>
          <div className="bar" role="group" aria-label="연습 목적">
            {choices.map((choice) => (
              <button
                key={choice.tier}
                disabled={busy}
                aria-pressed={choice.tier === tier}
                onClick={() => {
                  choose(choice.tier);
                  fail(false);
                }}
              >
                {purpose(choice.questions[0])} · {choice.questions.length}문항
              </button>
            ))}
          </div>
        </>
      )}
      {count >= 3 && (
        <div className="bar">
          {[3, 5]
            .filter((size) => size <= count)
            .map((size) => {
              const ongoing = sets.find(
                (s) =>
                  (s.tier ?? "A") === tier &&
                  s.done < size &&
                  s.questions.length === size,
              );
              return (
                <button
                  key={size}
                  className="primary"
                  disabled={busy}
                  onClick={() => {
                    if (!ongoing) return begin(size);
                    logAnalytics("m9_resume");
                    launch(ongoing);
                  }}
                >
                  {ongoing
                    ? size + "문항 세트 이어 풀기"
                    : size + "문항 맞춤 세트"}
                </button>
              );
            })}
        </div>
      )}
      {suggestions.map((q) => (
        <div key={q.question_id} className="m9-related">
          <p>
            {q.title} · {q.number}번<br />
            {q.reason
              ? [...new Set(q.reason.split(" · "))].join(" · ")
              : "같은 단원·유형에서 " +
                q.concepts
                  ?.filter((c) => origin.concepts?.includes(c))
                  .join(", ") +
                " 개념을 연습해요."}{" "}
            <br />
            {q.fresh ? "아직 풀지 않은 문제예요." : "전에 풀어본 문제예요."}
          </p>
          <button onClick={() => single(q)}>연계 문제 더 풀기</button>
        </div>
      ))}
      {sets.map(
        (s) =>
          s.done === s.questions.length && (
            <button key={s.id} onClick={() => completed(s)}>
              {purpose(s)} · 연계 {s.done}문항 완료 · 정답 {s.hits}문항 · 연습
              결과 확인
            </button>
          ),
      )}
      {error && (
        <p role="alert">문제 세트를 시작할 수 없어요. 다시 시도해 주세요.</p>
      )}
    </>
  );
}

function Practice({
  api,
  attempt,
  origin,
  target: q,
  series,
  next,
  finish,
  review,
  memory,
  revision,
  refresh,
}: Context & {
  origin: Item;
  target: Question;
  memory: Map<string, Uint8Array>;
  series?: Series;
  finish: (s: Series) => void;
  review: boolean;
  next: (s: Series) => void;
  revision: string;
  refresh: () => void;
}) {
  const [view, show] = useState<"paper" | "solution">("paper");
  const [verifiedPaper, verify] = useState(false);
  const [jump, go] = useState({
    page: q.passage_page ?? q.paper_page ?? 1,
    passage: !!q.passage_page,
  });
  const opened = useRef(new Set<string>());
  const unavailable = useCallback(() => {
    verify(false);
    opened.current.clear();
  }, []);

  const missed = origin.current === false;
  const ready = useCallback(
    (page: number) => {
      if (view === "paper") {
        opened.current.add("page:" + page);
        if (
          (!q.passage_page || opened.current.has("page:" + q.passage_page)) &&
          (!q.paper_page || opened.current.has("page:" + q.paper_page))
        )
          verify(true);
      }
      if (!opened.current.has(view) && missed && !review) {
        opened.current.add(view);
        note(
          api,
          attempt,
          revision,
          view === "paper" ? "open" : "solution",
          origin.question_id,
          q.question_id,
          series?.id,
        );
      }
    },
    [
      view,
      missed,
      review,
      origin.question_id,
      q.question_id,
      q.paper_page,
      q.passage_page,
      series?.id,
      api,
      attempt,
      revision,
    ],
  );
  const heading = useRef<HTMLElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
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
    if (
      review ||
      !valid ||
      busy ||
      grade ||
      !verifiedPaper ||
      origin.current !== false
    )
      return;
    wait(true);
    fail(false);
    try {
      if (request.current?.answer !== Number(answer))
        request.current = { answer: Number(answer), id: crypto.randomUUID() };
      const result = await api.rpc<Grade>(
        series ? "app96_m9_session" : "app96_m9",
        {
          ...(series ? { p_action: "submit", p_set: series.id } : {}),
          p_owner: api.owner,
          p_attempt: attempt,
          p_origin: origin.question_id,
          p_question: q.question_id,
          p_answer: request.current.answer,
          p_request: request.current.id,
          p_revision: revision,
        },
      );
      if (
        result.state !== "graded" ||
        (series &&
          (!result.set ||
            result.set.id !== series.id ||
            (result.set.tier ?? "A") !== (series.tier ?? "A") ||
            result.set.origin !== origin.question_id ||
            result.set.done !== series.done + 1 ||
            result.set.hits !== series.hits + (result.correct ? 1 : 0) ||
            result.set.questions.length !== series.questions.length ||
            !series.questions.every(
              (q, i) =>
                q.question_id === result.set?.questions[i].question_id &&
                (q.tier ?? "A") === (result.set?.questions[i].tier ?? "A"),
            ))) ||
        result.answer !== Number(answer) ||
        result.related !== related ||
        !result.accepted?.length ||
        result.accepted.includes(result.answer) !== result.correct
      )
        throw Error();
      set(
        series && result.set
          ? {
              ...result,
              set: {
                ...result.set,
                questions: series.questions.map((entry, i) =>
                  i === series.done
                    ? {
                        ...entry,
                        answer: result.answer,
                        accepted: result.accepted,
                        correct: result.correct,
                      }
                    : entry,
                ),
              },
            }
          : result,
      );
      request.current = undefined;
      refresh();
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }
  const shared = grade?.set?.questions
    .slice(grade.set.done)
    .some((other) => other.solution_id === q.solution_id);
  const page = view === "solution" ? q.solution_page : jump.page;
  const progress = grade?.set ?? series;
  const feedback = review ? q : grade;
  const solutionAllowed = !shared && (!!feedback || !missed);
  return (
    <section className="m9-task" ref={heading} tabIndex={-1}>
      <h3>{related ? purpose(q) : missed ? "다시 풀기" : "문항 확인"}</h3>
      <p>
        {q.title} · {q.subject} {q.variant} · {q.number}번
      </p>
      <div className="m9-work">
        <div className="m9-source">
          <div className="bar">
            {view === "solution" ? (
              <>
                <strong>정답과 해설</strong>
                <button onClick={() => show("paper")}>문제지</button>
              </>
            ) : (
              <>
                {q.passage_page && (
                  <button
                    onClick={() => go({ page: q.passage_page!, passage: true })}
                  >
                    공통 지문 {q.passage_page}쪽
                  </button>
                )}
                {!q.paper_page && <small>첫 쪽에서 열려요. {q.number}번을 직접 찾아 주세요.</small>}
                {q.paper_page && (
                  <button
                    onClick={() => go({ page: q.paper_page!, passage: false })}
                  >
                    문항으로 · {q.number}번
                  </button>
                )}
                <button onClick={() => go({ page: 1, passage: true })}>
                  전체 시험지
                </button>
              </>
            )}
          </div>
          <Pdf
            key={view}
            jump={view === "paper" ? jump : undefined}
            memory={memory}
            api={api}
            exam={q.exam_id}
            subject={
              (view === "paper" ? q.paper_subject_id : q.solution_subject_id) ??
              q.exam_subject_id
            }
            explanation={view === "solution"}
            pin={{
              id: view === "paper" ? q.paper_id : q.solution_id,
              digest: view === "paper" ? q.paper_sha256 : q.solution_sha256,
              page: page ?? 1,
              question: q.question_id,
              anchorPage: view === "paper" ? q.paper_page : q.solution_page,
              box: view === "paper" ? q.paper_box : q.solution_box,
            }}
            onVerified={ready}
            onUnavailable={view === "paper" ? unavailable : undefined}
          />
        </div>
        <div className="m9-answer">
          {progress && series && (
            <>
              <strong>
                {review ? "연습 결과" : "맞춤 세트"} ·{" "}
                {series.questions.findIndex(
                  (row) => row.question_id === q.question_id,
                ) + 1}{" "}
                / {series.questions.length}문항
              </strong>
              <progress
                aria-label="완료한 문항"
                value={progress.done}
                max={progress.questions.length}
              />
              <small>
                {progress.done}문항 완료 ·{" "}
                {Math.round((100 * progress.done) / progress.questions.length)}%
              </small>
              <ol className="m9-history" aria-label="문항별 진행">
                {progress.questions.map((row, i) => (
                  <li
                    key={row.question_id}
                    data-hit={i < progress.done ? row.correct : undefined}
                    aria-current={
                      row.question_id === q.question_id ? "step" : undefined
                    }
                  >
                    {i + 1}{" "}
                    {i < progress.done
                      ? mark(row)
                      : row.question_id === q.question_id
                        ? "풀이 중"
                        : "대기"}
                  </li>
                ))}
              </ol>
            </>
          )}
          <b>{lesson(q)}</b>
          {related && q.reason && <small>{q.reason}</small>}
          {missed && !feedback && (
            <>
              {!verifiedPaper && q.passage_page && (
                <small>
                  공통 지문과 {q.number}번 문제를 모두 열면 답을 입력할 수
                  있어요.
                </small>
              )}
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
                        if (/^\d{0,3}$/.test(e.target.value))
                          edit(e.target.value);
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
                    채점 결과를 확인하지 못했어요. 같은 답으로 다시 시도해
                    주세요.
                  </p>
                )}
              </form>
            </>
          )}
          {feedback && (
            <div
              role="status"
              className="m9-feedback"
              data-hit={feedback.correct}
            >
              <strong>
                {feedback.correct ? "○ " : "× "}
                <span>
                  {feedback.correct ? "정답입니다." : "다시 확인해 보세요."}
                </span>
              </strong>
              <div>
                <b>내 답 {feedback.answer}</b>
                <b>정답 {feedback.accepted?.join(", ")}</b>
              </div>
            </div>
          )}
          {shared && (
            <small>
              같은 해설에 다음 문제의 답이 있어요. 함께 나온 문제를 모두 푼 뒤
              해설을 볼 수 있어요.
            </small>
          )}
          <div className="bar">
            {solutionAllowed && view === "paper" && (
              <button
                onClick={() => {
                  show("solution");
                  heading.current?.focus();
                }}
              >
                해설 보기
              </button>
            )}
            {grade?.set &&
              (grade.set.done < grade.set.questions.length ? (
                <button className="primary" onClick={() => next(grade.set!)}>
                  다음 문제
                </button>
              ) : (
                <button className="primary" onClick={() => finish(grade.set!)}>
                  세트 완료 · 연습 결과 확인
                </button>
              ))}
            {grade && !grade.set && (
              <button
                onClick={() => {
                  if (view === "solution") {
                    opened.current.clear();
                    verify(false);
                  }
                  set(undefined);
                  edit("");
                  show("paper");
                }}
              >
                다시 연습하기
              </button>
            )}
          </div>
          {solutionAllowed &&
            /^https:\/\/(?:(?:www\.)?legendstudy\.com|mpool\.cbe\.go\.kr)\//.test(
              q.source,
            ) && (
              <a href={q.source} target="_blank" rel="noreferrer">
                기출 출처 보기
              </a>
            )}
        </div>
      </div>
    </section>
  );
}

function mark(q: Question) {
  return q.correct === true
    ? "○ 정답"
    : q.correct === false
      ? "× 오답"
      : "완료";
}
function lesson(q: Question) {
  return [...new Set([q.unit, q.item_type].filter(Boolean))].join(" · ");
}
function SetResult({
  series,
  review,
  choices,
  choose,
  finish,
}: {
  series: Series;
  review: (q: Question) => void;
  choices: ReturnType<typeof options>;
  choose: (t: Tier) => void;
  finish: () => void;
}) {
  const heading = useRef<HTMLElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const percent = Math.round((100 * series.hits) / series.questions.length);
  return (
    <section className="m9-result" tabIndex={-1} ref={heading}>
      <h2>맞춤 세트 연습 결과</h2>
      <div className="m9-overview">
        <span>
          정답률 <b>{percent}%</b>
        </span>
        <span>
          {series.questions.length}문항 중 정답 <b>{series.hits}문항</b>
        </span>
        <div className="analysis-meter" aria-hidden>
          <i style={{ width: percent + "%" }} />
        </div>
      </div>
      <p>{purpose(series)} · 모의고사 성적과 따로 기록해요.</p>
      <ol className="m9-outcomes">
        {series.questions.map((q, i) => (
          <li key={q.question_id} data-hit={q.correct}>
            <strong>
              {i + 1}. {mark(q)}
            </strong>
            <span>
              {lesson(q)}
              <small>
                {q.title} · {q.number}번
              </small>
            </span>
            {typeof q.correct === "boolean" && q.answer != null &&
            q.accepted?.length && q.accepted.includes(q.answer) === q.correct ? (
              <button onClick={() => review(q)}>{q.correct ? "맞힌 문제 다시 보기" : "틀린 문제 다시 확인"}</button>
            ) : null}
          </li>
        ))}
      </ol>
      <details>
        <summary>상세 결과</summary>감점 {series.loss}점
      </details>
      <h3>다음 연습</h3>
      <div className="bar">
        {choices.map(({ tier, questions }) => (
          <button key={tier} onClick={() => choose(tier)}>
            {purpose(questions[0])}
          </button>
        ))}
        <button className="primary" onClick={finish}>
          학습 분석으로 돌아가기
        </button>
      </div>
    </section>
  );
}
