import { GradeTrend } from "./grade-trend";
import { observe } from "@/lib/my/analysis-evidence";
import { GradeExplorer, personalQA } from "./personal";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { Load, Tabs, useAction, type View } from "./student";
import type { API, Fields } from "./core";
type Context = {
  entry_year: number;
  academic_year: number;
  grade: number;
  semester: number;
  curriculum: string;
  school_office?: string;
  school_code?: string;
};
type Values = Fields & {
  subject_group: string;
  subject_name: string;
  scheme: string;
  credits?: number;
  units?: number;
  rank_grade?: number;
  achievement?: string;
};
export type Course = {
  context: Context;
  id: string;
  revision: number;
  values: Values;
};
type Item = { id: string; expected_revision: number; values: Values };
type Draft = {
  revision: number;
  payload?: { version: number; context: Context; rows: Item[] };
};
type Term = {
  average: number | null;
  academic_year: number;
  semester: number;
  grade: number;
  missing_count: number;
};
type Metric = {
  missing_count?: number;
  latest_term?: Term;
  prior_term?: Term;
  change?: number | null;
  scheme: string;
  group: string;
  average: number | null;
  count: number;
  eligible_count: number;
};
type Cap = { grades: boolean; targets: boolean; admissions_analysis: boolean };
const base = "/score-analysis/";
const summary = (c: Context) =>
  c.academic_year + "년 · " + c.grade + "학년 " + c.semester + "학기";
export function School({ api, page, params }: View) {
  const read = useCallback(
    () => api.rpc<Cap>("internal_lab_capabilities"),
    [api],
  );
  const metrics = useCallback(
    () => api.rpc<Metric[]>("internal_grade_metrics"),
    [api],
  );
  const courses = useCallback(
    () => api.rpc<Course[]>("internal_grade_list"),
    [api],
  );
  const grades = useCallback(async () => {
    const [courses, draft, profile] = await Promise.all([
      api.rpc<Course[]>("internal_grade_list"),
      api.rpc<Draft>("internal_grade_draft_get"),
      api.client
        .from("profiles")
        .select("neis_office_code,neis_school_code")
        .eq("id", api.owner)
        .maybeSingle(),
    ]);
    return {
      courses,
      draft,
      school: {
        school_office: profile.data?.neis_office_code ?? undefined,
        school_code: profile.data?.neis_school_code ?? undefined,
      },
    };
  }, [api]);
  return (
    <Load read={read}>
      {(caps) => (
        <>
          <Tabs
            area="score"
            page={page}
            grades={caps.grades}
            targets={caps.targets}
          />
          {page === "goals" || page === "admissions" ? (
            caps.targets ? (
              <Goals api={api} id={params.get("id")} />
            ) : (
              <p>현재 이용할 수 없어요.</p>
            )
          ) : page === "grades" ? (
            caps.grades ? (
              <Load read={grades}>
                {(data) => <Editor api={api} {...data} />}
              </Load>
            ) : (
              <p>현재 이용할 수 없어요.</p>
            )
          ) : (
            <>
              {caps.grades && (
                <Load read={metrics}>
                  {(rows) => <Metrics rows={rows} home={!page} />}
                </Load>
              )}
              {personalQA && caps.grades && page === "metrics" && (
                <Load read={courses}>
                  {(rows) => (
                    <GradeExplorer key={api.owner} api={api} courses={rows} />
                  )}
                </Load>
              )}
              {!page && (
                <>
                  {caps.grades && (
                    <div className="pair">
                      <article>
                        <h2>학기별 성적 관리</h2>
                        <p>과목별 성적을 한 번에 등록하고 수정하세요.</p>
                        <a className="action" href={base + "grades/"}>
                          성적 관리 →
                        </a>
                      </article>
                      <article>
                        <h2>성적 분석</h2>
                        <p>학기별 변화와 교과별 성적을 비교하세요.</p>
                        <a className="action" href={base + "metrics/"}>
                          분석 보기 →
                        </a>
                      </article>
                    </div>
                  )}
                  {caps.targets && (
                    <article>
                      <h2>목표 대학 · 입시 분석</h2>
                      <p>희망 대학과 모집단위, 전형을 관리하세요.</p>
                      <a className="action" href={base + "goals/"}>
                        목표 대학 관리 →
                      </a>
                    </article>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
    </Load>
  );
}
function Metrics({ rows, home }: { rows: Metric[]; home: boolean }) {
  return (
    <article className={home ? "tint" : ""}>
      <h2>{home ? "나의 내신" : "성적 분석"}</h2>
      {rows.length === 0 && <p>등록된 내신 성적이 없어요.</p>}
      {["rank5", "rank9"].map((s) => {
        const group = rows.filter((r) => r.scheme === s),
          total = group.find((r) => r.group === "overall");
        const terms = group
          .filter((r) => /^term:\d{4}:[1-3]:[12]$/.test(r.group))
          .sort((a, b) => a.group.localeCompare(b.group));
        const prev = total?.prior_term,
          last = total?.latest_term;
        const termLabel = (t: Term) =>
          t.academic_year + "년 " + t.semester + "학기";
        const delta =
          personalQA &&
          typeof total?.change === "number" &&
          prev &&
          last &&
          prev.average != null &&
          last.average != null &&
          prev.missing_count === 0 &&
          last.missing_count === 0
            ? observe(
                "G2",
                last.average - prev.average,
                termLabel(prev) + " → " + termLabel(last),
                [prev, last].map((t) => [
                  [t.academic_year, t.grade, t.semester].join(":"),
                  null,
                ]),
                { comparison: true },
              )
            : null;
        const table = ["term:", "subject:"].map((prefix) => (
          <section key={prefix}>
            <h3>{prefix === "term:" ? "학기별 변화" : "교과별 비교"}</h3>
            {group
              .filter((r) => r.group.startsWith(prefix))
              .sort((a, b) => a.group.localeCompare(b.group))
              .map((r) => (
                <div className="row" key={r.group}>
                  <b className="grow">
                    {r.group
                      .slice(prefix.length)
                      .replace(/^(\d+):(\d):(\d)$/, "$1년 $2학년 $3학기")}
                  </b>
                  {r.eligible_count}/{r.count}과목{" "}
                  <strong>
                    {r.average == null ? "—" : r.average + "등급"}
                  </strong>
                </div>
              ))}
          </section>
        ));
        return !total ? null : (
          <section key={s}>
            <h3>
              {s === "rank5" ? "5" : "9"}등급제 ·{" "}
              {total.average == null
                ? "산출 자료 부족"
                : total.average + "등급"}
            </h3>
            {delta?.value != null && (
              <p>
                {delta.period} · {Math.abs(delta.value).toFixed(2)}등급{" "}
                {delta.value < 0 ? "개선" : delta.value > 0 ? "하락" : "변화"}
              </p>
            )}
            <div
              className={
                personalQA && !home && terms.length > 0
                  ? "grade-pair"
                  : undefined
              }
            >
              {!home && personalQA && terms.length > 0 && (
                <GradeTrend
                  max={s === "rank5" ? 5 : 9}
                  periods={terms.map((r) => {
                    const [, year, , term] = r.group.split(":");
                    return Number(year) * 2 + Number(term);
                  })}
                  means={terms.map((r) => (r.missing_count ? null : r.average))}
                />
              )}
              {!home &&
                (personalQA ? (
                  <details>
                    <summary>학기별·교과별 상세 표</summary>
                    {table}
                  </details>
                ) : (
                  table
                ))}
            </div>
          </section>
        );
      })}
      <a className="primary" href={base + "grades/"}>
        성적 등록 →
      </a>
    </article>
  );
}
export function cohort(entry: number) {
  return entry >= 2025
    ? { curriculum: "2022", scheme: "rank5", max: 5 }
    : { curriculum: "2015", scheme: "rank9", max: 9 };
}
function blank(entry: number): Item {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    values: {
      subject_group: "",
      subject_name: "",
      scheme: cohort(entry).scheme,
    },
  };
}
function Editor({
  api,
  courses,
  draft,
  school,
}: {
  api: API;
  courses: Course[];
  draft: Draft;
  school: Partial<Context>;
}) {
  const year = new Date().getFullYear();
  const [term, filter] = useState(""),
    [ctx, context] = useState<Context>({
      entry_year: year,
      academic_year: year,
      grade: 1,
      semester: 1,
      curriculum: cohort(year).curriculum,
      ...school,
    });
  const [items, set] = useState(() => [blank(year)]),
    [temp, saveDraft] = useState(draft),
    [restored, restore] = useState(false);
  const { run, status, busy, setMsg } = useAction();
  const edit = items.some((i) => i.expected_revision > 0);
  function update(id: string, patch: Fields) {
    set(
      items.map((i) =>
        i.id === id ? { ...i, values: { ...i.values, ...patch } } : i,
      ),
    );
  }
  function load(course: Course) {
    context(course.context);
    set([
      {
        id: course.id,
        expected_revision: course.revision,
        values: course.values,
      },
    ]);
    restore(false);
    document.getElementById("editor")?.scrollIntoView();
  }
  async function save(isDraft: boolean) {
    const payload = {
      version: 1,
      context: ctx,
      rows: items.map((i) => {
        const values = { ...i.values };
        delete values.distribution_validation;
        return { ...i, values };
      }),
    };
    if (isDraft) {
      if (
        temp.payload &&
        !restored &&
        !confirm("기존 임시저장 내용을 교체할까요?")
      )
        return;
      saveDraft(
        await api.rpc<Draft>("internal_grade_draft_save", {
          p_expected: temp.revision,
          p_payload: payload,
          p_request: api.request([temp.revision, payload]),
        }),
      );
      restore(true);
      setMsg("임시저장했어요.");
      return;
    }
    if (!ctx.school_office || !ctx.school_code)
      throw Error("MY에서 학교를 먼저 선택해 주세요.");
    if (
      items.some(
        (i) => !i.values.subject_name.trim() || !i.values.subject_group.trim(),
      )
    )
      throw Error("교과와 과목명을 입력해 주세요.");
    const batch = items.map((i) => ({ ...i, context: ctx }));
    await api.rpc("internal_grade_save_batch", {
      p_items: batch,
      p_request: api.request(batch),
    });
    if (restored && temp.payload) {
      try {
        await api.rpc("internal_grade_draft_remove", {
          p_expected: temp.revision,
          p_request: api.request(["delete draft", temp.revision]),
        });
      } catch {
        alert("성적은 저장했어요. 변경된 임시저장은 유지했어요.");
      }
    }
    location.reload();
  }
  return (
    <>
      <article>
        <h2>학기별 성적</h2>
        <select
          aria-label="학기 조회"
          value={term}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">전체 학기</option>
          {[...new Set(courses.map((c) => summary(c.context)))].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        {!courses.length && <p className="empty">등록된 과목이 없어요.</p>}
        {courses
          .filter((c) => !term || summary(c.context) === term)
          .map((c) => (
            <div key={c.id} className="row">
              <b className="grow">
                {c.values.subject_name}
                <small>
                  {summary(c.context)} · {c.values.subject_group}
                </small>
              </b>
              {c.values.credits ?? c.values.units ?? "—"}학점·단위　
              {c.values.rank_grade ?? "—"}등급　{c.values.achievement}
              <button disabled={busy} onClick={() => load(c)}>
                수정
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  if (confirm(c.values.subject_name + " 기록을 삭제할까요?"))
                    void run(async () => {
                      await api.rpc("internal_grade_remove", {
                        p_id: c.id,
                        p_expected: c.revision,
                        p_request: api.request(["remove", c.id, c.revision]),
                      });
                      location.reload();
                    });
                }}
              >
                삭제
              </button>
            </div>
          ))}
      </article>
      <article id="editor">
        <h2>{edit ? "성적 수정" : "성적 등록 · 직접 입력"}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => save(false));
          }}
        >
          <fieldset disabled={busy}>
            {temp.payload && (
              <button
                type="button"
                onClick={() => {
                  const d = temp.payload!;
                  if (
                    !confirm(
                      "임시저장 내용을 불러올까요? 현재 입력한 내용이 교체돼요.",
                    )
                  )
                    return;
                  context({ ...school, ...d.context });
                  set(d.rows);
                  restore(true);
                }}
              >
                임시저장 복원
              </button>
            )}
            <fieldset className="bar" disabled={edit}>
              {(
                ["entry_year", "academic_year", "grade", "semester"] as const
              ).map((k, i) => (
                <label key={k}>
                  {["입학연도", "학년도", "학년", "학기"][i]}
                  <select
                    value={ctx[k]}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      if (k === "entry_year") {
                        if (
                          items.some(
                            (i) => i.values.subject_name || i.values.rank_grade,
                          ) &&
                          !confirm(
                            "입학연도를 변경하면 과목명 외의 입력값을 초기화합니다. 변경할까요?",
                          )
                        )
                          return;
                        context({
                          ...ctx,
                          entry_year: n,
                          curriculum: cohort(n).curriculum,
                          academic_year: n + ctx.grade - 1,
                        });
                        set(
                          items.map((t) => {
                            const v = t.values;
                            return {
                              ...t,
                              values: {
                                subject_group: v.subject_group,
                                subject_name: v.subject_name,
                                scheme: cohort(n).scheme,
                              },
                            };
                          }),
                        );
                      } else
                        context({
                          ...ctx,
                          [k]: n,
                          ...(k === "grade"
                            ? { academic_year: ctx.entry_year + n - 1 }
                            : {}),
                        });
                    }}
                  >
                    {Array.from(
                      { length: i < 2 ? year - 2015 : i === 2 ? 3 : 2 },
                      (_, j) => (
                        <option key={j}>{i < 2 ? year + 2 - j : j + 1}</option>
                      ),
                    )}
                  </select>
                </label>
              ))}
              <b>
                {ctx.curriculum} 교육과정 · {ctx.curriculum === "2022" ? 5 : 9}
                등급제
              </b>
            </fieldset>
            <datalist id="fields">
              {[
                "국어",
                "수학",
                "영어",
                "사회",
                "과학",
                "한국사",
                "체육",
                "예술",
                "기술·가정",
                "제2외국어",
                "교양",
              ].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </datalist>
            <datalist id="subjects">
              {[
                ...new Set([
                  ...courses.map((c) => c.values.subject_name),
                  "공통국어1",
                  "공통수학1",
                  "공통영어1",
                  "통합과학1",
                  "통합사회1",
                  "한국사1",
                ]),
              ].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </datalist>
            {items.map(({ id, values: v }, i) => {
              const nine = ctx.curriculum === "2015",
                rank = ["rank9", "rank5"].includes(v.scheme);
              function field(
                k: string,
                name: string,
                min = 0,
                max = 100000,
                step = 0.01,
              ) {
                return (
                  <label>
                    {name}
                    <input
                      type="number"
                      min={min}
                      max={max}
                      step={step}
                      value={String(v[k] ?? "")}
                      onChange={(e) =>
                        update(id, {
                          [k]:
                            e.target.value === ""
                              ? undefined
                              : Number(e.target.value),
                        })
                      }
                    />
                  </label>
                );
              }
              return (
                <section key={id}>
                  <div className="row entry">
                    <label>
                      교과
                      <input
                        list="fields"
                        required
                        value={v.subject_group ?? ""}
                        onChange={(e) =>
                          update(id, { subject_group: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      과목
                      <input
                        list="subjects"
                        required
                        value={v.subject_name ?? ""}
                        onChange={(e) =>
                          update(id, { subject_name: e.target.value })
                        }
                      />
                    </label>
                    {field(
                      v.units != null || (nine && v.credits == null)
                        ? "units"
                        : "credits",
                      "학점 · 단위",
                      0.01,
                    )}
                    {rank &&
                      field("rank_grade", "석차등급", 1, nine ? 9 : 5, 1)}
                  </div>
                  <details>
                    <summary>상세 성적 · {i + 1}번째 과목</summary>
                    <div className="bar">
                      {(rank || v.scheme === "achievement") && (
                        <label>
                          성취도
                          <select
                            value={v.achievement ?? ""}
                            onChange={(e) =>
                              update(id, {
                                achievement: e.target.value || undefined,
                              })
                            }
                          >
                            <option value="">미입력</option>
                            {(v.course_profile === "achievement_ac"
                              ? "ABC"
                              : "ABCDE"
                            )
                              .split("")
                              .map((x) => (
                                <option key={x}>{x}</option>
                              ))}
                          </select>
                        </label>
                      )}
                      {rank && (
                        <>
                          {field("raw_score", "원점수")}
                          {field("maximum_score", "만점", 0.01)}
                          {field("mean", "과목 평균")}
                          {nine && field("stddev", "표준편차")}
                        </>
                      )}
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => set(items.filter((t) => t.id !== id))}
                        >
                          입력 행 제거
                        </button>
                      )}
                    </div>
                  </details>
                </section>
              );
            })}
            <div className="bar">
              <button
                type="button"
                onClick={() => set([...items, blank(ctx.entry_year)])}
              >
                ＋ 과목 추가
              </button>
              <button type="button" onClick={() => void run(() => save(true))}>
                임시저장
              </button>
              <button className="primary" disabled={!items.length}>
                전체 저장
              </button>
            </div>
          </fieldset>
          {status}
        </form>
      </article>
    </>
  );
}
type Rule = {
  id: string;
  university_name: string;
  campus?: string;
  unit: string;
  track: string;
  admission_year: number;
  rank_scale: number;
  source?: { url: string; title: string };
};
type Goal = { id: string; revision: number; catalog: Rule; catalog_id: string };
function Goals({ api, id }: { api: API; id: string | null }) {
  const router = useRouter();
  const read = useCallback(
    async () =>
      Promise.all([
        api.rpc<Rule[]>("internal_admissions_catalog"),
        api.rpc<Goal[]>("internal_admissions_goal_list"),
      ]),
    [api],
  );
  const [school, select] = useState(""),
    [unit, choose] = useState(""),
    [rule, pick] = useState(""),
    [edit, set] = useState<Goal>();
  const { run, busy, status } = useAction();
  function change(remove?: Goal) {
    void run(async () => {
      const item = remove || edit,
        args = {
          p_expected: item?.revision ?? 0,
          p_id: item?.id ?? api.request(["goal", rule]),
          ...(!remove ? { p_catalog_id: rule } : {}),
        };
      if (remove && !confirm("목표 대학에서 삭제할까요?")) return;
      await api.rpc(
        remove
          ? "internal_admissions_goal_remove"
          : "internal_admissions_goal_save",
        { ...args, p_request: api.request(args) },
      );
      if (id) router.push(base + "goals/");
      else location.reload();
    });
  }
  return (
    <Load read={read}>
      {([rules, goals]) => {
        const options = rules.filter((r) => r.university_name === school);
        const selected =
          rules.find((r) => r.id === (rule || id)) ??
          goals.find((g) => g.catalog_id === id)?.catalog;
        return (
          <>
            <article>
              <h2>나의 목표 대학</h2>
              {!goals.length && <p>등록한 목표 대학이 없어요.</p>}
              {goals.map((g) => (
                <div className="row" key={g.id}>
                  <strong className="grow">
                    {g.catalog.university_name} · {g.catalog.unit}
                    <small>
                      {g.catalog.admission_year} · {g.catalog.track}
                    </small>
                  </strong>
                  <a
                    className="action"
                    href={base + "admissions/?id=" + g.catalog_id}
                  >
                    전형 정보
                  </a>
                  <button
                    disabled={busy}
                    onClick={() => {
                      set(g);
                      select(g.catalog.university_name);
                      choose(g.catalog.unit);
                      pick(g.catalog_id);
                    }}
                  >
                    수정
                  </button>
                  <button disabled={busy} onClick={() => change(g)}>
                    삭제
                  </button>
                </div>
              ))}
            </article>
            <article>
              <h2>목표 대학 {edit ? "수정" : "등록"}</h2>
              <div className="bar">
                <label>
                  대학
                  <select
                    value={school}
                    onChange={(e) => {
                      select(e.target.value);
                      choose("");
                      pick("");
                    }}
                  >
                    <option value="">선택</option>
                    {[...new Set(rules.map((r) => r.university_name))]
                      .sort()
                      .map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                  </select>
                </label>
                <label>
                  모집단위
                  <select
                    value={unit}
                    onChange={(e) => {
                      choose(e.target.value);
                      pick("");
                    }}
                  >
                    <option value="">선택</option>
                    {[...new Set(options.map((r) => r.unit))]
                      .sort()
                      .map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                  </select>
                </label>
                <label>
                  전형
                  <select value={rule} onChange={(e) => pick(e.target.value)}>
                    <option value="">선택</option>
                    {options
                      .filter((r) => r.unit === unit)
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.admission_year} · {r.campus} {r.track} ·{" "}
                          {r.rank_scale}등급제
                        </option>
                      ))}
                  </select>
                </label>
                <button
                  className="primary"
                  disabled={!rule || busy}
                  onClick={() => change()}
                >
                  {edit ? "수정 저장" : "목표 등록"}
                </button>
              </div>
              {status}
            </article>
            {selected && (
              <article>
                <h2>
                  {selected.university_name} · {selected.unit}
                </h2>
                <p>
                  {selected.admission_year}학년도 · {selected.track} ·{" "}
                  {selected.rank_scale}등급제
                </p>
                {selected.source?.url?.startsWith("https://") && (
                  <a
                    className="action"
                    href={selected.source.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {selected.source.title || "공식 전형 자료"} ↗
                  </a>
                )}
                <p>
                  지원 조건과 공개 입결은 대학의 공식 자료에서 확인해 주세요.
                  현재 교과 환산은 제공되지 않아요.
                </p>
              </article>
            )}
          </>
        );
      }}
    </Load>
  );
}
