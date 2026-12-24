import { ExamPatterns } from "./repeated";
import { personalQA } from "./personal";
import { useRouter } from "next/navigation";
import { useState, useCallback, type FormEvent } from "react";
import {
  type API,
  type Paper,
  type RecordRow,
  grade,
  catalog,
  shortTitle,
  history,
  wrongEnabled,
} from "./core";
import { type View, Tabs, Start, Load, useAction } from "./student";
import { Play, Results, Notes } from "./play";
const base = "/exam-analysis/";
function label(p: Paper) {
  return [p.subject, p.paper_variant].join(" · ");
}
export function Exam(v: View) {
  const { page, api, params } = v;
  const papers = useCallback(() => catalog(api), [api]);
  const records = useCallback(() => history(api), [api]);
  return (
    <>
      <Tabs area="exam" page={page} />
      {!page && <Start />}
      {page === "scoring" || page === "score-input" ? (
        <Load read={papers}>
          {(rows) => <SelectExam {...v} papers={rows} />}
        </Load>
      ) : page === "scoring/play" ? (
        <Play {...v} />
      ) : page === "results" ? (
        <Results {...v} />
      ) : page.startsWith("wrong-notes") ? (
        wrongEnabled ? (
          <Notes {...v} />
        ) : (
          <p>서비스 준비 중이에요.</p>
        )
      ) : (
        <Load read={records}>
          {(rows) => (
            <Records
              api={api}
              rows={rows}
              home={!page}
              id={page === "records/detail" ? params.get("id") || "-" : ""}
            />
          )}
        </Load>
      )}
      {!page && (
        <>
          {wrongEnabled && (
            <article>
              <h2>나의 오답노트</h2>
              <p>틀린 문제와 미응답 문항을 다시 확인하세요.</p>
              <a className="action" href={base + "wrong-notes/"}>
                오답노트 보기 →
              </a>
            </article>
          )}
          {process.env.NEXT_PUBLIC_APP96_QA === "true" &&
            process.env.NEXT_PUBLIC_APP96_ADMISSIONS === "true" && (
              <a className="action" href="/admissions/">입시 LAB · 대학별 반영점수 확인 →</a>
            )}
        </>
      )}
    </>
  );
}
function SelectExam({ api, page, papers, params }: View & { papers: Paper[] }) {
  const router = useRouter();
  const manual = page === "score-input";
  const [filter, change] = useState({ year: "", grade: "", type: "" }),
    [exam, choose] = useState(params.get("exam") || ""),
    [key, pick] = useState("");
  const matches = papers.filter((p) =>
    Object.entries(filter).every(
      ([k, v]) => !v || String(p[k as keyof typeof filter]) === v,
    ),
  );
  const exams = [...new Map(matches.map((p) => [p.exam, p])).values()];
  const options = matches.filter((p) => p.exam === exam);
  const current = options.find((p) => p.answer_key_version_id === key);
  return (
    <>
      <article>
        <h2>{manual ? "성적 직접 입력" : "시험 · 과목 선택"}</h2>
        <div className="bar">
          {(["year", "grade", "type"] as const).map((k, i) => (
            <label key={k}>
              {["학년도", "학년", "시험 유형"][i]}
              <select
                value={filter[k]}
                onChange={(e) => {
                  change({ ...filter, [k]: e.target.value });
                  choose("");
                  pick("");
                }}
              >
                <option value="">전체</option>
                {[...new Set(papers.map((p) => p[k]))].map((v) => (
                  <option key={v} value={v}>
                    {k === "type"
                      ? {
                          csat: "수능",
                          national_mock: "전국연합",
                          evaluation_mock: "모의평가",
                          mock_csat: "모의평가",
                        }[String(v)] || v
                      : v}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <label>
          시험 고르기 · {exams.length}회
          <select
            value={exam}
            onChange={(e) => {
              choose(e.target.value);
              pick("");
            }}
          >
            <option value="">시험 선택</option>
            {exams.map((p) => (
              <option key={p.exam} value={p.exam}>
                {p.date} · 고{p.grade} · {p.title}
              </option>
            ))}
          </select>
        </label>
        {!manual && (
          <div className="bar">
            <label className="grow">
              과목 · 선택과목 · 시험지
              <select
                value={key}
                disabled={!options.length}
                onChange={(e) => pick(e.target.value)}
              >
                <option value="">과목 선택</option>
                {options.map((p) => (
                  <option
                    key={p.answer_key_version_id}
                    value={p.answer_key_version_id}
                  >
                    {label(p)} · {p.question_count}문항
                  </option>
                ))}
              </select>
            </label>
            <button
              className="primary"
              disabled={!current}
              onClick={() => router.push(base + "scoring/play/?paper=" + key)}
            >
              채점 시작 →
            </button>
          </div>
        )}
        {current && <p>채점 가능 · {current.max_score}점 만점</p>}
      </article>
      {manual && options.length > 0 && (
        <Manual key={exam} api={api} options={options} />
      )}
    </>
  );
}
export function subjectInput(p: Paper, form: FormData, i: number) {
  const raw = String(form.get("score" + i) ?? ""),
    g = String(form.get("grade" + i) ?? "");
  if (!raw && !g) return [];
  if (
    (raw && (!/^\d+(\.\d{1,3})?$/.test(raw) || Number(raw) > p.max_score)) ||
    (g && !/^[1-9]$/.test(g))
  )
    throw Error("원점수와 등급을 확인해 주세요.");
  const variant = form.get("variant" + i);
  return [
    {
      exam_subject_id: p.exam_subject_id,
      paper_variant: variant
        ? p.paper_variant.replace(/(공통|홀수형)$/, String(variant))
        : p.paper_variant,
      raw_score: raw ? Number(raw) : null,
      student_grade: g ? Number(g) : null,
    },
  ];
}
function Manual({
  api,
  options,
  edit,
}: {
  api: API;
  options: Paper[];
  edit?: RecordRow;
}) {
  const router = useRouter();
  const { busy, run, status } = useAction();
  const groups = new Map<string, Paper[]>();
  const [extras, extra] = useState(1);
  const inquiry = options.filter((p) =>
    ["사회탐구", "과학탐구", "통합"].includes(p.category || ""),
  );
  const other = options.filter(
    (p) =>
      !inquiry.includes(p) &&
      !["국어", "수학", "영어", "한국사"].includes(p.subject),
  );
  if (edit) groups.set(edit.subject_label, options);
  else {
    for (const k of ["국어", "수학", "영어", "한국사"]) {
      const list = options.filter((p) => p.subject === k);
      if (list.length) groups.set(k, list);
    }
    for (let j = 0; j < Math.min(2, inquiry.length); j++)
      groups.set("탐구 " + (j + 1), inquiry);
    for (let j = 0; j < Math.min(extras, other.length); j++)
      groups.set("기타 " + (j + 1), other);
  }
  const [chosen, pick] = useState<Record<number, number>>({});
  const rows = [...groups.values()].map(
    (list, i) =>
      list[chosen[i] ?? ([...groups.keys()][i] === "탐구 2" ? 1 : 0)],
  );
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void run(async () => {
      const subjects = rows.flatMap((p, i) => subjectInput(p, form, i));
      if (
        new Set(subjects.map((x) => x.exam_subject_id)).size !== subjects.length
      )
        throw Error("같은 과목은 한 번만 선택해 주세요.");
      if (!subjects.length)
        throw Error("한 과목 이상 점수 또는 등급을 입력해 주세요.");
      const payload = {
        exam_content_item_id: options[0].exam,
        input_method: "self_reported",
        subjects,
        ...(edit ? { id: edit.id, revision: edit.revision } : {}),
      };
      await api.rpc("save_own_manual_scores", {
        p_owner: api.owner,
        p_payload: { ...payload, request_id: api.request(payload) },
      });
      const detail = base + "records/detail/?id=" + options[0].exam;
      // The edited record may already be open. Reload its client-side RPC data.
      if (edit) location.assign(detail);
      else router.push(detail);
    });
  }
  return (
    <form onSubmit={save}>
      <article>
        <h2>{edit ? "기록 수정" : "과목별 성적"}</h2>
        <p>원점수나 등급 중 하나만 입력해도 돼요. 입력한 등급을 우선해요.</p>
        <fieldset disabled={busy}>
          {[...groups.values()].map((list, i) => {
            const p = rows[i];
            return (
              <div className="row entry" key={[...groups.keys()][i]}>
                <label>
                  {[...groups.keys()][i]}
                  {list.length > 1 ? (
                    <select
                      value={list.indexOf(p)}
                      onChange={(e) =>
                        pick({ ...chosen, [i]: Number(e.target.value) })
                      }
                    >
                      {list.map((x, n) => (
                        <option key={x.answer_key_version_id} value={n}>
                          {x.subject === p.subject &&
                          ["국어", "수학"].includes(x.subject)
                            ? x.paper_variant.split(" · ")[0]
                            : label(x)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <small>
                      {p.subject === [...groups.keys()][i]
                        ? p.paper_variant
                        : label(p)}
                    </small>
                  )}
                </label>
                {!edit &&
                p.type === "csat" &&
                /(공통|홀수형)$/.test(p.paper_variant) ? (
                  <label>
                    시험지 형식
                    <select name={"variant" + i}>
                      <option>홀수형</option>
                      <option>짝수형</option>
                    </select>
                  </label>
                ) : (
                  <span />
                )}
                <label>
                  원점수 / {p.max_score}
                  <input
                    key={p.answer_key_version_id}
                    name={"score" + i}
                    inputMode="decimal"
                    type="number"
                    step=".001"
                    min={0}
                    max={p.max_score}
                    defaultValue={edit?.raw_score ?? ""}
                  />
                </label>
                <label>
                  등급
                  <select
                    key={p.answer_key_version_id}
                    name={"grade" + i}
                    defaultValue={edit?.student_grade || ""}
                  >
                    <option value="">미입력</option>
                    {Array.from({ length: 9 }, (_, j) => (
                      <option key={j}>{j + 1}</option>
                    ))}
                  </select>
                </label>
              </div>
            );
          })}
          <div className="bar">
            {!edit && extras < other.length && (
              <button type="button" onClick={() => extra(extras + 1)}>
                ＋ 기타 과목 추가
              </button>
            )}
            <button className="primary">
              {edit ? "수정 저장" : "전체 저장"}
            </button>
            {edit && (
              <button
                type="button"
                onClick={() => {
                  if (confirm("이 과목의 직접 입력 기록을 삭제할까요?"))
                    void run(async () => {
                      await api.rpc("delete_own_manual_score", {
                        p_owner: api.owner,
                        p_id: edit.id,
                        p_revision: edit.revision,
                      });
                      router.push(base + "records/");
                    });
                }}
              >
                삭제
              </button>
            )}
          </div>
        </fieldset>
        {status}
      </article>
    </form>
  );
}
function Records({
  api,
  rows,
  home,
  id,
}: {
  api: API;
  rows: RecordRow[];
  home: boolean;
  id: string;
}) {
  const [edit, set] = useState<RecordRow>(),
    [filter, change] = useState(["", "", "", ""]);
  const fields = (r: RecordRow) => [
    String(r.year),
    String(r.grade_level),
    r.subject_label,
    r.attempt_id ? "자동채점" : "직접 입력",
  ];
  const filtered = rows.filter(
    (r) =>
      (!id || r.exam_id === id) &&
      fields(r).every((x, i) => !filter[i] || filter[i] === x),
  );
  const groups = [...new Set(filtered.map((r) => r.exam_id))];
  return (
    <>
      <article>
        <h2>
          {home ? "나의 최근 성적" : id ? "성적 상세" : "시험별 성적 기록"}
        </h2>
        {!home && !id && (
          <div className="bar">
            {["연도", "학년", "과목", "입력 방식"].map((title, i) => (
              <label key={title}>
                {title}
                <select
                  value={filter[i]}
                  onChange={(e) =>
                    change(filter.map((x, j) => (j === i ? e.target.value : x)))
                  }
                >
                  <option value="">전체</option>
                  {[...new Set(rows.map((r) => fields(r)[i]))]
                    .filter(Boolean)
                    .map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                </select>
              </label>
            ))}
          </div>
        )}
        {personalQA && !home && (
          <ExamPatterns
            key={JSON.stringify([
              api.owner,
              id,
              filter,
              filtered.map((r) => r.attempt_id ?? r.id),
            ])}
            rows={filtered}
            api={api}
          />
        )}
        {!groups.length && (
          <p className="empty">
            표시할 성적이 없어요. 시험을 채점하거나 점수를 입력해 보세요.
          </p>
        )}
        {groups.slice(0, home ? 2 : undefined).map((group) => {
          const records = filtered.filter((r) => r.exam_id === group);
          return (
            <section key={group}>
              <div className="row">
                <h3 className="grow">{shortTitle(records[0].exam_title)}</h3>
                {!id && (
                  <a
                    className="action"
                    href={base + "records/detail/?id=" + group}
                  >
                    상세 보기
                  </a>
                )}
              </div>
              {records.map((r) => (
                <div className="row exam-record" key={r.attempt_id || r.id}>
                  <strong className="grow">
                    {r.subject_label} · {r.paper_variant}
                    <small>
                      {r.attempt_id ? "자동채점" : "직접 입력"} ·{" "}
                      {new Date(r.submitted_at).toLocaleDateString("ko-KR")}
                    </small>
                  </strong>
                  <div className="exam-values">
                    <span>
                      {r.raw_score ?? "—"} / {r.max_score}점
                    </span>
                    <b>{grade(r)}</b>
                  </div>
                  {id && (
                    <div className="exam-actions">
                      {r.attempt_id ? (
                        <>
                          <a
                            className="action"
                            href={base + "results/?attempt=" + r.attempt_id}
                          >
                            채점 결과
                          </a>
                          {wrongEnabled && (
                            <a
                              href={
                                base + "wrong-notes/?attempt=" + r.attempt_id
                              }
                            >
                              오답노트
                            </a>
                          )}
                        </>
                      ) : (
                        <button onClick={() => set(r)}>수정 · 삭제</button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </section>
          );
        })}
        <div className="bar">
          <a className="action" href={base + "score-input/"}>
            점수 입력
          </a>
          {(home || id) && (
            <a className="action" href={base + "records/"}>
              전체 기록 보기
            </a>
          )}
        </div>
      </article>
      {edit && (
        <Manual
          key={edit.id}
          api={api}
          edit={edit}
          options={[
            {
              ...edit,
              exam: edit.exam_id,
              subject: edit.subject_label,
            } as unknown as Paper,
          ]}
        />
      )}
    </>
  );
}
