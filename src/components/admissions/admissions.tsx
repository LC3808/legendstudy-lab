"use client";
import { useState, useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useAuth } from "../auth-context";
import { addTarget, editTarget, readMyProfile } from "@/lib/my/data";
import { showsApplications } from "@/lib/my/contract";
import { ApplicationsPanel, type ApplicationSeed } from "../my/applications";
import { AdmissionDayEventsPanel } from "../my/admission-day-events";
import { DataStatus, useOwnerData } from "../my/owner-data";
import {
  admissionDayLabel,
  admissionEventLabels,
  type AdmissionEventType,
} from "@/lib/my/admission-day-events";
import {
  Year,
  Tabs,
  Scope,
  useScope,
  Actions,
  Source,
  route,
  LabLinks,
  Identity,
  useRpc,
} from "./shared";
import {
  rpc,
  schoolYear,
  type Event,
  type Page,
  type Goal,
  type Row,
  type Overview,
} from "./model";
import { GoalEditor } from "./goal";
import { GoalComparison } from "./compare-goals";
import { Explore } from "./explore";
import "./admissions.css";
import { ScorePanel } from "./score-panel";

const overview = (c: SupabaseClient) => rpc<Overview>(c, "my_overview");
const titles = {
  home: "입시 LAB",
  search: "대학·학과 검색",
  calendar: "입시 일정",
  my: "나의 입시 관리",
  university: "대학 상세",
  unit: "모집단위 상세",
};
export function Admissions({ page }: { page: Page }) {
  const { user, status, recoveryActive } = useAuth();
  if (status === "loading" || recoveryActive)
    return <p role="status">계정을 확인하고 있습니다.</p>;
  return <Workspace page={page} key={user?.id || "guest"} />;
}
function Workspace({ page }: { page: Page }) {
  const params = useSearchParams();
  const router = useRouter();
  const [selected, select] = useState<number>();
  const profile = useOwnerData(readMyProfile, true);
  const { client, owner, data, reload, error } = useOwnerData(overview, true);
  const [editor, edit] = useState<{ row: Row; goal?: Goal }>();
  const [busy, wait] = useState(false),
    [message, warn] = useState("");
  const requested = Number(params.get("year"));
  const year =
    selected ??
    (Number.isInteger(requested) && requested >= 2023 && requested <= 2035
      ? requested
      : schoolYear(profile.data));
  useEffect(() => {
    if (!owner) return;
    window.addEventListener("focus", reload);
    window.addEventListener("pageshow", reload);
    return () => {
      window.removeEventListener("focus", reload);
      window.removeEventListener("pageshow", reload);
    };
  }, [owner, reload]);
  const login =
    "/login/?next=" +
    encodeURIComponent(
      "/admissions/" +
        (page === "home" ? "" : page + "/") +
        "?" +
        params.toString(),
    );
  async function star(row: Row) {
    if (!client || !owner) {
      router.push(login);
      return;
    }
    if (!data || busy) return;
    const current = data.interests.find(
      (x) => x.university_id === row.university_id,
    );
    if (!current && data.interests.length >= 5)
      return warn("관심 대학은 최대 5개입니다. 나의 입시에서 관리하세요.");
    if (
      current &&
      !confirm(
        row.name +
          " 관심을 해제할까요? 연결된 내신 LAB 목표 및 이력도 삭제될 수 있습니다. 입시 LAB 목표는 유지됩니다.",
      )
    )
      return;
    wait(true);
    warn("");
    try {
      if (current) await editTarget(client, owner, current.id, null);
      else await addTarget(client, owner, row.university_id);
      reload();
    } catch {
      warn("관심 대학을 변경하지 못했습니다. 최대 5개까지 등록할 수 있어요.");
      reload();
    } finally {
      wait(false);
    }
  }
  const menu =
    page === "calendar"
      ? 2
      : ["university", "unit", "search"].includes(page)
        ? 1
        : 0;
  return (
    <Scope.Provider
      value={{
        year,
        owner: owner ?? undefined,
        data,
        edit: (row, goal) => (owner ? edit({ row, goal }) : router.push(login)),
        star,
        busy,
        refresh: reload,
      }}
    >
      <div className="ac" id="main-content">
        <div className="ac-line">
          <h1>{titles[page]}</h1>
          {page !== "unit" && page !== "my" && (
            <Year
              year={year}
              onChange={(n) => {
                select(n);
                const url = new URL(location.href);
                url.searchParams.set("year", String(n));
                url.searchParams.delete("offset");
                history.replaceState(null, "", url);
              }}
            />
          )}
        </div>
        <nav aria-label="입시 LAB" className="ac-tabs">
          {["나의 입시", "대학 검색", "입시 일정"].map((x, i) => (
            <a
              key={x}
              aria-current={i === menu ? "page" : undefined}
              href={
                "/admissions/" +
                ["", "search/", "calendar/"][i] +
                "?year=" +
                year
              }
            >
              {x}
            </a>
          ))}
        </nav>
        {owner && error && <DataStatus error reload={reload} />}
        {message && (
          <p role="alert">
            {message} <a href="/admissions/my/">나의 입시 관리</a>
          </p>
        )}
        {!owner && ["home", "my"].includes(page) && (
          <section>
            <h2>목표 대학을 등록해 보세요</h2>
            <p>대학과 입시 정보는 로그인 없이도 확인할 수 있어요.</p>
            <div className="ac-line">
              <a href={login}>로그인</a>
              <a href={"/admissions/search/?year=" + year}>대학·학과 검색 →</a>
            </div>
          </section>
        )}
        {page === "home" || page === "my" ? (
          <>
            {owner && !data && !error && (
              <p role="status">내 대학을 확인하고 있어요.</p>
            )}
            {data && (
              <Manage
                eligible={showsApplications(profile.data)}
                all={page === "my"}
              />
            )}
            {!owner && <Calendar />}
          </>
        ) : page === "calendar" ? (
          <>
            <Calendar />
            {owner && (
              <div className="my-dashboard">
                <AdmissionDayEventsPanel />
              </div>
            )}
          </>
        ) : (
          <Explore page={page} key={year + page} />
        )}
        {editor && <GoalEditor {...editor} close={() => edit(undefined)} />}
      </div>
    </Scope.Provider>
  );
}

function Manage({ all, eligible }: { all: boolean; eligible: boolean }) {
  const { data, year, edit, refresh } = useScope();
  const [filter, choose] = useState("전체");
  const [seed, apply] = useState<ApplicationSeed | null>(null);
  if (!data) return null;
  const { interests, goals, applications, internal, changes } = data;
  const targets = all ? goals : goals.filter((g) => g.year === year);
  const include = (kind: string) => filter === "전체" || filter === kind;
  return (
    <>
      <div className="ac-stats">
        {[
          "관심 " + interests.length + "개 대학",
          "목표 " +
            new Set(targets.map((g) => g.university_id)).size +
            "개 대학 · " +
            targets.length +
            "건",
          "지원 " +
            applications.filter((a) => all || a.admission_year === year)
              .length +
            "건",
        ].map((x) => (
          <span key={x}>{x}</span>
        ))}
      </div>
      {all && (
        <Tabs
          items={["전체", "관심", "목표", "지원"]}
          active={filter}
          choose={choose}
        />
      )}
      {process.env.NEXT_PUBLIC_APP96_QA === "true" &&
        all &&
        include("목표") && <GoalComparison goals={targets} />}
      {include("목표") && <ScorePanel compact={!all} goalIds={targets.map(g=>g.id)} />}
      <div className={all ? "" : "ac-split"}>
        <div>
          {include("목표") && (
            <>
              <div className="ac-line">
                <h2>나의 목표</h2>
                {!all && (
                  <a href={"/admissions/my/?year=" + year}>전체 보기 →</a>
                )}
              </div>
              {!targets.length && (
                <section>
                  아직 등록한 목표가 없어요. 대학만 먼저 선택해도 됩니다.
                </section>
              )}
              {targets.slice(0, all ? undefined : 3).map((g) => (
                <section key={g.id}>
                  <Identity row={g} />
                  <h3>
                    {g.unit ||
                      (g.manual_unit
                        ? g.manual_unit + " · 이름으로 등록"
                        : "학과 미정")}
                  </h3>
                  <p>
                    {g.year}학년도 · {g.tracks.join(" · ") || "전형 미정"}
                  </p>
                  <ScorePanel row={g} />
                  {g.next_date && (
                    <strong>
                      {g.next_date} · {admissionDayLabel(g.next_date)}
                    </strong>
                  )}
                  <div className="ac-line">
                    <a href={route(g)}>입시 정보 →</a>
                    <button onClick={() => edit(g, g)}>편집</button>
                    {all && eligible && (
                      <button
                        onClick={() => {
                          choose("지원");
                          apply({
                            university: { id: g.university_id, name: g.name },
                            division: g.unit || g.manual_unit || "",
                            year: g.year,
                            campus: g.campus,
                            phase:
                              g.tracks.length === 1 &&
                              g.track_phases?.[0] === "정시"
                                ? "정시"
                                : undefined,
                            track:
                              g.tracks.length === 1 ? g.tracks[0] : undefined,
                            key: crypto.randomUUID(),
                          });
                        }}
                      >
                        실제 지원 기록
                      </button>
                    )}
                  </div>
                  {all && <LabLinks id={g.university_id} />}
                </section>
              ))}
              <a
                className="ac-primary"
                href={"/admissions/search/?year=" + year}
              >
                + 목표 대학 추가
              </a>
              {all &&
                internal.map((i) => (
                  <section key={i.id}>
                    내신 목표 · {i.name} {i.catalog?.unit}
                    <a href="/score-analysis/">내신 LAB</a>
                  </section>
                ))}
            </>
          )}
          {all && include("관심") && (
            <>
              <h2>관심 대학</h2>
              {!interests.length && (
                <a href="/admissions/search/">관심 대학 찾기 →</a>
              )}
              {interests.map((i) => (
                <section key={i.id}>
                  <a href={route({ ...i, year })}>
                    {i.name} {i.intended_division}
                  </a>
                  <Actions
                    row={{ ...i, year, manual_unit: i.intended_division }}
                  />
                </section>
              ))}
            </>
          )}
          {all && include("지원") && (
            <div className="my-dashboard">
              <h2>지원과 결과</h2>
              {!eligible && !applications.length && (
                <a href="/account/">
                  고3·N수생 지원 기록은 MY에서 학년을 확인해 주세요.
                </a>
              )}
              <ApplicationsPanel
                allowCreate={eligible}
                seed={seed}
                clearSeed={() => {
                  apply(null);
                  refresh();
                }}
              />
            </div>
          )}
        </div>
        {!all && (
          <aside>
            <Calendar compact />
            <h2>최근 입시 정보 변경</h2>
            <section>
              {changes.length
                ? changes.map((x) => (
                    <div key={x.university_id + x.url + x.title}>
                      <Source url={x.url} title={x.name + " · " + x.title} />{" "}
                      {x.checked_on}
                    </div>
                  ))
                : "새로운 변경 사항이 없습니다."}
            </section>
            <LabLinks />
          </aside>
        )}
      </div>
    </>
  );
}

export function Calendar({
  compact = false,
  id,
}: {
  compact?: boolean;
  id?: string;
}) {
  const { year, owner, data } = useScope();
  const [filter, set] = useState(owner && !id ? "내 대학" : "전체");
  const { data: events, status } = useRpc<Event[]>("calendar", {
    p_year: year,
  });
  const schools = new Set(
    [
      ...(data?.interests || []),
      ...(data?.goals || []).filter((x) => x.year === year),
      ...(data?.applications || []).filter((x) => x.admission_year === year),
    ].map((x) => x.university_id),
  );
  const [today] = useState(() =>
    new Date(Date.now() + 32400000).toISOString().slice(0, 10),
  );
  const show = events
    ?.filter(
      (e) =>
        e.event_date &&
        (!compact || e.event_date >= today) &&
        (id
          ? e.university_id === id
          : filter === "전체" || schools.has(e.university_id)),
    )
    .sort((a, b) => a.event_date.localeCompare(b.event_date));
  return (
    <>
      <div className="ac-line">
        <h2>{compact ? "다가오는 입시 일정" : "공식 일정"}</h2>
        {compact && (
          <a href={"/admissions/calendar/?year=" + year}>전체 보기 →</a>
        )}
      </div>
      {!compact && !id && owner && (
        <Tabs items={["내 대학", "전체"]} active={filter} choose={set} />
      )}
      {status}
      {show && !show.length && (
        <section>
          해당 학년도의 공개 일정이 없습니다. 다른 학년도를 확인해 보세요.
        </section>
      )}
      {show?.slice(0, compact ? 3 : undefined).map((e) => (
        <section key={e.id}>
          <strong>
            {e.name} {e.campus} · {e.title}
          </strong>
          <p>
            {e.stage
              ? e.stage + "단계 발표"
              : admissionEventLabels[e.event_type as AdmissionEventType]}{" "}
            · {e.admission_names?.join(" / ")} {e.division_names?.join(" / ")}
          </p>
          <p>
            {e.start_date &&
              e.start_date +
                " " +
                (e.start_time?.slice(0, 5) || "시간 미공개") +
                " ~ "}
            {e.event_date} {e.event_time?.slice(0, 5) || "시간 미공개"} (한국
            시간)
          </p>
          <div className="ac-line">
            <b>
              {e.university_id
                ? admissionDayLabel(e.event_date)
                : "대학별 상세 일정 확인 필요"}
            </b>
            <Source url={e.source_url} title="공식 출처" />
          </div>
        </section>
      ))}
    </>
  );
}
