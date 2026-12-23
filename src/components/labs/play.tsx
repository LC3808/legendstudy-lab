import { LossExplorer, personalQA } from "./personal";
import { useRouter } from "next/navigation";
import { useCallback, useState, useEffect, useRef } from "react";
import { MaterialPdfViewer } from "../materials/pdf-viewer";
import { hashPdf } from "@/lib/materials/pdf";
import {
  type API,
  type Paper,
  type RecordRow,
  grade,
  wrongEnabled,
  catalog,
} from "./core";
import { Load, useAction, type View } from "./student";
const root = "/exam-analysis/";
type Question = {
  question_number: number;
  answer_type: "multiple_choice" | "numeric";
  points: number;
};
export type Answer = {
  awarded_points: number;
  question_number: number;
  submitted_answer: number | null;
  points_snapshot: number;
  accepted_answers_snapshot: number[];
  correct_answer_snapshot: number;
  all_credit_snapshot: boolean;
  is_correct: boolean;
};
export type Attempt = {
  id: string;
  user_id: string;
  answer_key_version_id?: string;
  raw_score: number;
  max_score: number;
  answers: Answer[];
};
type Note = {
  exam_id: string;
  exam_title: string;
  subject: string;
  exam_subject_id: string;
  key_id: string;
  number: number;
  submitted: number | null;
  accepted: number[];
  review_state: string;
  review_revision: number;
  variant: string;
};
async function prepare(api: API, key: string) {
  const p = (await catalog(api, key)).find(
    (p) => p.answer_key_version_id === key,
  );
  if (!p) throw Error();
  const { data, error } = await api.client
    .from("exam_questions")
    .select("question_number,answer_type,points")
    .eq("answer_key_version_id", key)
    .order("question_number")
    .returns<Question[]>();
  if (
    error ||
    data.length !== p.question_count ||
    data.some(
      (q, i) =>
        q.question_number !== i + 1 ||
        !["multiple_choice", "numeric"].includes(q.answer_type),
    )
  )
    throw Error();
  return { p, questions: data };
}
export function Play({ api, params }: View) {
  const key = params.get("paper") || "";
  const read = useCallback(() => prepare(api, key), [api, key]);
  return <Load read={read}>{(data) => <Sheet api={api} {...data} />}</Load>;
}
function Pdf({
  api,
  exam,
  subject,
  explanation = false,
}: {
  api: API;
  exam: string;
  subject: string;
  explanation?: boolean;
}) {
  const load = useCallback(async () => {
    const { data, error } = await api.client
      .from("resources")
      .select("id,title")
      .eq("content_item_id", exam)
      .eq("exam_subject_id", subject)
      .eq("resource_type", explanation ? "answer_explanation" : "question")
      .eq("is_active", true);
    const files = data?.filter(
      (r) => !r.title.includes("짝수형") && /\.pdf/i.test(r.title),
    );
    if (error || files?.length !== 1) throw Error();
    const id = files[0].id;
    await api.check();
    const token = (await api.client.auth.getSession()).data.session
      ?.access_token;
    if (!token) throw Error();
    const response = await fetch("/api/materials/exam-paper", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ id }),
      redirect: "error",
    });
    if (!response.ok) throw Error();
    const bytes = new Uint8Array(await response.arrayBuffer());
    await hashPdf(bytes);
    return bytes;
  }, [api, exam, subject, explanation]);
  return (
    <MaterialPdfViewer
      load={load}
      positionKey={["lab", api.owner, exam, subject, explanation].join(":")}
    />
  );
}
type Draft = { id: string; answers: (number | null)[]; end: number };
function minutes(p: Paper) {
  return p.subject === "국어"
    ? 80
    : p.subject === "수학"
      ? 100
      : p.subject === "영어"
        ? 70
        : p.subject === "한국사"
          ? 30
          : 30;
}
function Sheet({
  api,
  p,
  questions,
}: {
  api: API;
  p: Paper;
  questions: Question[];
}) {
  const router = useRouter();
  const storage =
    "ls-omr:" +
    api.owner +
    ":" +
    p.answer_key_version_id +
    ":" +
    p.scoring_version;
  const [draft, set] = useState<Draft>(() => {
    try {
      const old = JSON.parse(localStorage.getItem(storage) || "null");
      if (old?.answers?.length === questions.length && old.id && old.end)
        return old;
    } catch {}
    return {
      id: crypto.randomUUID(),
      answers: questions.map(() => null),
      end: Date.now() + minutes(p) * 60000,
    };
  });
  const [now, tick] = useState(Date.now),
    [paper, show] = useState(false),
    [saved, mark] = useState(true);
  const { run, status, busy } = useAction(),
    done = useRef(false);
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    try {
      if (!done.current) localStorage.setItem(storage, JSON.stringify(draft));
    } catch {
      queueMicrotask(() => mark(false));
    }
  }, [storage, draft]);
  const remaining = Math.max(0, Math.ceil((draft.end - now) / 1000)),
    missing = draft.answers.filter((a) => a === null).length;
  function move(i: number) {
    document.getElementById("q" + i)?.focus();
  }
  function answer(i: number, x: number | null) {
    set((d) => ({ ...d, answers: d.answers.map((a, j) => (i === j ? x : a)) }));
  }
  function reset() {
    if (confirm("이 브라우저의 답안을 지우고 새로 시작할까요?"))
      set({
        id: crypto.randomUUID(),
        answers: questions.map(() => null),
        end: Date.now() + minutes(p) * 60000,
      });
  }
  function submit() {
    if (!confirm("미응답 " + missing + "문항이 있어요. 지금 채점할까요?"))
      return;
    void run(async () => {
      const result = await api.rpc<Attempt>("submit_mock_attempt", {
        p_attempt_id: draft.id,
        p_study_session_id: null,
        p_answer_key_version_id: p.answer_key_version_id,
        p_grade_cutoff_version_id: p.grade_cutoff_version_id,
        p_scoring_version: p.scoring_version,
        p_answers: draft.answers.map((choice, i) => ({
          question_number: i + 1,
          choice,
        })),
      });
      if (result.id !== draft.id || result.user_id !== api.owner) throw Error();
      const verified = await api.rpc<Attempt>("fetch_own_mock_attempt", {
        p_attempt_id: draft.id,
      });
      if (
        verified.user_id !== api.owner ||
        verified.id !== draft.id ||
        verified.answers.length !== draft.answers.length ||
        verified.answers.some(
          (a) => draft.answers[a.question_number - 1] !== a.submitted_answer,
        )
      )
        throw Error(
          "저장한 답안을 확인하지 못했어요. 성적 기록을 확인해 주세요.",
        );
      done.current = true;
      try {
        localStorage.removeItem(storage);
      } catch {}
      router.push(root + "results/?attempt=" + draft.id);
    });
  }
  return (
    <>
      <h2>
        {p.title} · {p.subject} · {p.paper_variant}
      </h2>
      <div className="mobile bar">
        <button aria-pressed={!paper} onClick={() => show(false)}>
          답안
        </button>
        <button aria-pressed={paper} onClick={() => show(true)}>
          시험지
        </button>
      </div>
      <div className="desk">
        <article className={paper ? "" : "away"}>
          <h3>시험지</h3>
          <Pdf api={api} exam={p.exam} subject={p.exam_subject_id} />
        </article>
        <article className={paper ? "away" : ""}>
          <div className="bar">
            <b className="grow">
              남은 시간 {Math.floor(remaining / 60)}:
              {String(remaining % 60).padStart(2, "0")}
            </b>
            <button
              disabled={!missing}
              onClick={() => move(draft.answers.indexOf(null))}
            >
              미응답 {missing} →
            </button>
          </div>
          <button onClick={reset} disabled={busy}>
            다시 시작
          </button>
          <small>객관식은 숫자 1~5, 문항 이동은 ↑ ↓</small>
          <fieldset disabled={busy}>
            <div className="answers">
              {questions.map((q, i) => (
                <div
                  key={i}
                  className="question"
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                      e.preventDefault();
                      move(i + (e.key === "ArrowDown" ? 1 : -1));
                    }
                    if (
                      q.answer_type === "multiple_choice" &&
                      /^[1-5]$/.test(e.key) &&
                      !e.metaKey &&
                      !e.ctrlKey &&
                      !e.altKey
                    ) {
                      e.preventDefault();
                      answer(i, +e.key);
                      move(i + 1);
                    }
                  }}
                >
                  <b>{i + 1}</b>
                  {q.answer_type === "numeric" ? (
                    <input
                      id={"q" + i}
                      aria-label={i + 1 + "번 단답"}
                      inputMode="numeric"
                      placeholder="0~999"
                      value={draft.answers[i] ?? ""}
                      onChange={(e) => {
                        const s = e.target.value;
                        if (/^\d{0,3}$/.test(s))
                          answer(i, s === "" ? null : +s);
                      }}
                    />
                  ) : (
                    [1, 2, 3, 4, 5].map((x) => (
                      <button
                        key={x}
                        id={x === 1 ? "q" + i : undefined}
                        aria-label={i + 1 + "번 답 " + x}
                        aria-pressed={draft.answers[i] === x}
                        onClick={() =>
                          answer(i, draft.answers[i] === x ? null : x)
                        }
                      >
                        {x}
                      </button>
                    ))
                  )}
                </div>
              ))}
            </div>
            <div className="bar">
              <small className="grow">
                {saved ? "이 브라우저에 자동 저장" : "자동 저장 불가"} ·{" "}
                {questions.length - missing}/{questions.length}
              </small>
              <button className="primary" onClick={submit}>
                채점하기
              </button>
            </div>
          </fieldset>
          {status}
        </article>
      </div>
    </>
  );
}
export function Results({ api, params }: View) {
  const id = params.get("attempt"),
    [filter, change] = useState("전체");
  const [selected, pick] = useState<number[] | null>(null);
  const read = useCallback(async () => {
    const [r, rows] = await Promise.all([
      api.rpc<Attempt>("fetch_own_mock_attempt", { p_attempt_id: id }),
      api.rpc<RecordRow[]>("list_own_mock_results", {
        p_attempt_id: id,
        p_limit: 1,
        p_year: null,
        p_grade_level: null,
        p_subject_id: null,
        p_before_at: null,
        p_before_id: null,
      }),
    ]);
    if (
      !id ||
      r.id !== id ||
      r.user_id !== api.owner ||
      rows[0]?.attempt_id !== id
    )
      throw Error();
    return { r, row: rows[0] };
  }, [id, api]);
  const state = (a: Answer) =>
    a.is_correct ? "정답" : a.submitted_answer == null ? "미응답" : "오답";
  const matches = (a: Answer, label: string) =>
    label === "전체" ||
    (personalQA && label === "미응답"
      ? a.submitted_answer === null
      : state(a) === label);
  return (
    <Load read={read}>
      {({ r, row }) => (
        <>
          <article className="tint">
            <h2>
              {row.exam_title} · {row.subject_label}
            </h2>
            <h3 className="exam-values">
              <span>
                {r.raw_score} / {r.max_score}점
              </span>
              <span>{grade(row)}</span>
            </h3>
            <p>
              {row.grade_kind === "estimated"
                ? "기존 등급컷에 따른 예상 범위입니다."
                : row.grade_kind === "confirmed"
                  ? "확정 등급 기준"
                  : "등급 근거가 아직 없어요."}
            </p>
            <div className="bar">
              {wrongEnabled && (
                <a
                  className="primary"
                  href={root + "wrong-notes/?attempt=" + id}
                >
                  오답노트 보기
                </a>
              )}
              <a className="action" href={root + "records/"}>
                성적 기록 보기
              </a>
              <a
                className="action"
                href={root + "scoring/?exam=" + row.exam_id}
              >
                다른 과목 채점
              </a>
            </div>
          </article>
          {personalQA && (
            <LossExplorer
              attempt={r}
              select={(rows, label) => {
                pick(
                  label === "전체" ? null : rows.map((a) => a.question_number),
                );
                change(label);
                if (label !== "전체")
                  document.getElementById("selected-answers")?.focus();
              }}
            />
          )}
          <article>
            <h2 id="selected-answers" tabIndex={-1}>
              문항별 결과 · {filter}
              {selected && " (" + selected.length + "개)"}
            </h2>
            <div className="bar">
              {["전체", "정답", "오답", "미응답"].map((k) => (
                <button
                  key={k}
                  aria-pressed={filter === k}
                  onClick={() => {
                    pick(null);
                    change(k);
                  }}
                >
                  {k} {r.answers.filter((a) => matches(a, k)).length}
                </button>
              ))}
            </div>
            {personalQA && selected?.length === 0 && (
              <p>해당하는 문항이 없어요.</p>
            )}
            {r.answers
              .filter((a) =>
                selected
                  ? selected.includes(a.question_number)
                  : matches(a, filter),
              )
              .map((a) => (
                <div className="row" key={a.question_number}>
                  <b className="grow">
                    {a.question_number}번 · {a.points_snapshot}점
                  </b>
                  내 답 {a.submitted_answer ?? "—"}　정답{" "}
                  {a.all_credit_snapshot
                    ? "모두 인정"
                    : (a.accepted_answers_snapshot?.join(", ") ??
                      a.correct_answer_snapshot)}
                  <b>{state(a)}</b>
                  {personalQA &&
                    selected?.length === 1 &&
                    wrongEnabled &&
                    !a.is_correct && (
                      <a
                        className="action"
                        href={
                          root +
                          "wrong-notes/?attempt=" +
                          encodeURIComponent(id!) +
                          (r.answer_key_version_id
                            ? "&key=" +
                              encodeURIComponent(r.answer_key_version_id) +
                              "&number=" +
                              a.question_number
                            : "")
                        }
                      >
                        오답노트에서 복습하기
                      </a>
                    )}
                </div>
              ))}
          </article>
        </>
      )}
    </Load>
  );
}
export function Notes({ api, params }: View) {
  const attempt = params.get("attempt"),
    key = params.get("key"),
    number = Number(params.get("number"));
  const [exam, choose] = useState(""),
    [subject, pick] = useState(""),
    { run, busy, status } = useAction();
  const read = useCallback(async () => {
    const notes: Note[] = [];
    for (;;) {
      const last = notes.at(-1);
      const rows: Note[] = await api.rpc("list_own_wrong_notes", {
        p_kind: "all",
        p_after_key: last?.key_id ?? null,
        p_after_number: last?.number ?? 0,
        p_limit: 50,
        p_exam: null,
        p_subject: null,
        p_attempt: attempt,
        p_visibility: "active",
      });
      notes.push(...rows);
      if (rows.length < 50) break;
      if (
        last?.key_id === rows.at(-1)?.key_id &&
        last?.number === rows.at(-1)?.number
      )
        throw Error();
    }
    return notes;
  }, [api, attempt]);
  return (
    <Load read={read}>
      {(rows) => {
        const n = rows.find((n) => n.key_id === key && n.number === number);
        if (key)
          return n ? (
            <article>
              <h2>
                {n.exam_title} · {n.subject} {n.number}번
              </h2>
              <p>
                내 답 {n.submitted ?? "미응답"}　정답{" "}
                {n.accepted?.join(", ") || "확인 불가"}
              </p>
              <div className="bar">
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const args = {
                        p_key: key,
                        p_number: number,
                        p_expected_revision: n.review_revision,
                        p_state:
                          n.review_state === "reviewed"
                            ? "to_review"
                            : "reviewed",
                      };
                      await api.rpc("set_wrong_note_review_state", {
                        ...args,
                        p_event: api.request(args),
                      });
                      location.reload();
                    })
                  }
                >
                  {n.review_state === "reviewed"
                    ? "다시 복습하기"
                    : "복습 완료"}
                </button>
                <a
                  className="action"
                  href={
                    root +
                    "wrong-notes/" +
                    (attempt ? "?attempt=" + attempt : "")
                  }
                >
                  목록
                </a>
              </div>
              {status}
              <div className="pair">
                <section>
                  <h3>문제지</h3>
                  <Pdf api={api} exam={n.exam_id} subject={n.exam_subject_id} />
                </section>
                <section>
                  <h3>정답과 해설</h3>
                  <Pdf
                    api={api}
                    exam={n.exam_id}
                    subject={n.exam_subject_id}
                    explanation
                  />
                </section>
              </div>
            </article>
          ) : (
            <p>문항을 찾지 못했어요.</p>
          );
        return (
          <article>
            <h2>나의 오답노트</h2>
            <div className="bar">
              <label>
                시험
                <select
                  value={exam}
                  onChange={(e) => {
                    choose(e.target.value);
                    pick("");
                  }}
                >
                  <option value="">전체 시험</option>
                  {[
                    ...new Map(
                      rows.map((n) => [n.exam_id, n.exam_title]),
                    ).entries(),
                  ].map(([id, title]) => (
                    <option key={id} value={id}>
                      {title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                과목
                <select value={subject} onChange={(e) => pick(e.target.value)}>
                  <option value="">전체 과목</option>
                  {[
                    ...new Set(
                      rows
                        .filter((n) => !exam || exam === n.exam_id)
                        .map((n) => n.subject),
                    ),
                  ].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            </div>
            {!rows.length && <p>복습할 문항이 없어요.</p>}
            {rows
              .filter(
                (n) =>
                  (!exam || exam === n.exam_id) &&
                  (!subject || subject === n.subject),
              )
              .map((n) => (
                <a
                  className="row"
                  key={n.key_id + n.number}
                  href={
                    root +
                    "wrong-notes/detail/?key=" +
                    n.key_id +
                    "&number=" +
                    n.number +
                    (attempt ? "&attempt=" + attempt : "")
                  }
                >
                  <strong className="grow">
                    {n.exam_title} · {n.subject} {n.number}번
                  </strong>
                  {n.review_state === "reviewed" ? "복습 완료" : "복습 필요"} →
                </a>
              ))}
          </article>
        );
      }}
    </Load>
  );
}
