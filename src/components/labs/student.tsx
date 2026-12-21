"use client";
import { useState, useMemo, useEffect, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useAuth } from "../auth-context";
import { service, wrongEnabled, type API } from "./core";
import { Exam } from "./exam";
import { School } from "./school";
import "./labs.css";

export type View = { api: API; page: string; params: URLSearchParams };
const examTabs = [
  ["", "홈"],
  ["scoring", "자동채점"],
  ["score-input", "점수 입력"],
  ["records", "성적 기록"],
  ["wrong-notes", "오답노트"],
];
const schoolTabs = [
  ["", "홈"],
  ["grades", "성적 관리"],
  ["metrics", "성적 분석"],
  ["goals", "목표 대학"],
];
export function Tabs({
  area,
  page,
  grades = true,
  targets = true,
}: {
  area: string;
  page: string;
  grades?: boolean;
  targets?: boolean;
}) {
  const active =
    page === "results"
      ? "scoring"
      : page === "admissions"
        ? "goals"
        : page.split("/")[0];
  return (
    <nav aria-label="LAB 메뉴">
      {(area === "exam" ? examTabs : schoolTabs)
        .filter(([k]) =>
          k === "wrong-notes"
            ? wrongEnabled
            : k === "goals"
              ? targets
              : ["grades", "metrics"].includes(k)
                ? grades
                : true,
        )
        .map(([key, label]) => (
          <a
            key={key}
            href={"/" + area + "-analysis/" + (key ? key + "/" : "")}
            aria-current={key === active ? "page" : undefined}
          >
            {label}
          </a>
        ))}
    </nav>
  );
}
export function StudentLab(props: { area: string; page: string }) {
  return (
    <Suspense fallback={<p role="status">LAB 준비 중…</p>}>
      <StudentContent {...props} />
    </Suspense>
  );
}
function StudentContent({ area, page }: { area: string; page: string }) {
  const { client, user, status, recoveryActive } = useAuth();
  const owner = user?.id;
  const api = useMemo(
    () => (client && owner ? service(client, owner) : null),
    [client, owner],
  );
  const query = useSearchParams().toString(),
    search = query ? "?" + query : "";
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload();
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const exam = area === "exam",
    path = "/" + area + "-analysis/" + (page ? page + "/" : "");
  const login = "/login/?next=" + encodeURIComponent(path + search);
  return (
    <section className="student-lab">
      <h1>{exam ? "수능" : "내신"} LAB</h1>
      <p>
        {exam
          ? "모의고사와 수능을 채점하고 학습의 변화를 확인하세요."
          : "학기별 성적을 관리하고 목표 대학을 준비하세요."}
      </p>
      {status === "loading" ? (
        <p role="status">계정을 확인하고 있어요.</p>
      ) : !api || recoveryActive ? (
        <>
          {exam && <Tabs area={area} page={page} />}
          {!page && exam && <Start />}
          <article>
            <h2>{exam ? "나의 성적 기록" : "나의 내신"}</h2>
            <p>앱과 같은 계정으로 로그인해 성적과 학습 기록을 이어가세요.</p>
            <a className="primary" href={login}>
              로그인
            </a>
          </article>
        </>
      ) : exam ? (
        <Exam
          key={owner + page + search}
          api={api}
          params={params}
          page={page}
        />
      ) : (
        <School
          key={owner + page + search}
          api={api}
          params={params}
          page={page}
        />
      )}
    </section>
  );
}
export function Start() {
  return (
    <div className="pair">
      <article>
        <h2>모의고사 · 수능 자동채점</h2>
        <p>시험과 과목을 선택하고 답안을 입력하세요.</p>
        <a className="primary" href="/exam-analysis/scoring/">
          자동채점 시작 →
        </a>
      </article>
      <article>
        <h2>성적 직접 입력</h2>
        <p>시험별 원점수와 등급을 한 번에 기록하세요.</p>
        <a className="action" href="/exam-analysis/score-input/">
          점수 입력 →
        </a>
      </article>
    </div>
  );
}
export function Load<T>({
  read,
  children,
}: {
  read: () => Promise<T>;
  children: (data: T) => ReactNode;
}) {
  const [state, set] = useState<{ data: T } | { error: true }>();
  useEffect(() => {
    let live = true;
    read().then(
      (data) => {
        if (live) set({ data });
      },
      () => {
        if (live) set({ error: true });
      },
    );
    return () => {
      live = false;
    };
  }, [read]);
  if (!state) return <p role="status">불러오는 중…</p>;
  if ("error" in state)
    return (
      <article role="alert">
        자료를 불러오지 못했어요.{" "}
        <button onClick={() => location.reload()}>다시 시도</button>
      </article>
    );
  return children(state.data);
}
export function useAction() {
  const [busy, setBusy] = useState(false),
    [msg, setMsg] = useState("");
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMsg("");
    try {
      await task();
    } catch (e) {
      setMsg(
        e instanceof Error && /[가-힣]/.test(e.message)
          ? e.message
          : "처리하지 못했어요. 다시 시도해 주세요.",
      );
    } finally {
      setBusy(false);
    }
  }
  return {
    run,
    busy,
    setMsg,
    status: <p role="status">{busy ? "처리 중…" : msg}</p>,
  };
}
