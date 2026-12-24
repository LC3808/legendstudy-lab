import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Calendar } from "./admissions";
import {
  Actions,
  Identity,
  LabLinks,
  Source,
  Tabs,
  route,
  useScope,
  useRpc,
} from "./shared";
import type { Row, Track, Uni, Unit } from "./model";
import { ScorePanel } from "./score-panel";
import { admissionAction } from "./score-data";
import { Outcomes } from "./outcomes";

export function Explore({ page }: { page: string }) {
  const params = useSearchParams();
  const id = params.get("id") || "";
  if (page === "search") return <Search />;
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id))
    return <a href="/admissions/search/">대학을 다시 선택해 주세요.</a>;
  return page === "unit" ? (
    <UnitView id={id} key={id} />
  ) : (
    <University id={id} key={id} />
  );
}

function University({ id }: { id: string }) {
  const { year } = useScope();
  const { data, status } = useRpc<Uni>("university_detail", {
    p_university_id: id,
    p_year: year,
  });
  const params = useSearchParams();
  const [selected, choose] = useState(params.get("campus") || "");
  if (!data) return status;
  const campus = data.campuses.find((c) => c.campus_id === selected);
  const row = { ...data, ...campus, year };
  return (
    <>
      <section>
        <Identity row={row} />
        {!!data.campuses.length && (
          <div className="ac-line">
            <button aria-pressed={!campus} onClick={() => choose("")}>
              전체 캠퍼스
            </button>
            {data.campuses.map((c) => (
              <button
                key={c.campus_id}
                aria-pressed={campus === c}
                onClick={() => choose(c.campus_id)}
              >
                {c.campus} · {c.region}
              </button>
            ))}
          </div>
        )}
        <Actions row={row} />
        <ScorePanel row={row} />
      </section>
      <div className="ac-split">
        <div>
          <h2>모집단위 · 수시 · 정시 · 입결</h2>
          <Search key={selected} id={id} campus={campus?.campus_id} />
        </div>
        <aside>
          <section>
            <h2>공식 자료</h2>
            <Source url={data.website} title="대학 홈페이지" />
            <Source url={data.admission_url} title="입학처" />
            {data.sources.map((s) => (
              <div key={s.title + s.url}>
                <Source {...s} />
              </div>
            ))}
            {!data.sources.length && (
              <p>이 학년도 모집 자료를 확인 중입니다.</p>
            )}
          </section>
          <Calendar id={id} />
          <LabLinks id={id} />
        </aside>
      </div>
    </>
  );
}
function Search({ id, campus }: { id?: string; campus?: string }) {
  const { year } = useScope();
  const params = useSearchParams();
  const [units, tab] = useState(!!id || params.get("kind") === "unit");
  const [q, query] = useState(params.get("q")?.slice(0, 60) || "");
  const [offset, turn] = useState(
    Math.max(0, parseInt(params.get("offset") || "0") || 0),
  );
  function change(text: string, kind: boolean, start: number) {
    query(text);
    tab(kind);
    turn(start);
    const url = new URL(location.href);
    url.searchParams.set("q", text);
    url.searchParams.set("kind", kind ? "unit" : "university");
    url.searchParams.set("offset", String(start));
    url.searchParams.set("year", String(year));
    if (campus) url.searchParams.set("campus", campus);
    else url.searchParams.delete("campus");
    history.replaceState(null, "", url);
  }
  const { data, status } = useRpc<Row[]>("search", {
    p_query: q.trim(),
    p_year: year,
    p_units: units,
    p_offset: offset,
    p_university_id: id ?? null,
    p_campus_id: campus ?? null,
  });
  return (
    <>
      <form
        role="search"
        className="ac-line"
        onSubmit={(e) => {
          e.preventDefault();
          change(q, units, 0);
        }}
      >
        <label>
          {id ? "모집단위 검색" : "대학·학과 통합 검색"}
          <input
            type="search"
            placeholder={
              id ? "학과 또는 계열" : "연대, 원주, 경영학과, 공학계열"
            }
            maxLength={60}
            value={q}
            onChange={(e) => change(e.target.value, units, 0)}
          />
        </label>
      </form>
      {!id && (
        <Tabs
          items={["대학", "학과·모집단위"]}
          active={units ? "학과·모집단위" : "대학"}
          choose={(x) => change(q, x !== "대학", 0)}
        />
      )}
      {status}
      {data && !data.length && (
        <section>
          <p>
            {q
              ? "검색 결과가 없습니다. 다른 이름이나 약칭을 입력해 보세요."
              : "이 학년도의 공개 자료가 없습니다. 다른 학년도를 확인해 보세요."}
          </p>
          {campus && (
            <a href={"/admissions/university/?id=" + id + "&year=" + year}>
              캠퍼스 미확인 자료까지 보기
            </a>
          )}
          <button onClick={() => change("", units, 0)}>검색 초기화</button>
        </section>
      )}
      {data?.map((r) => (
        <section
          className="ac-result"
          key={[r.university_id, r.campus_id, r.unit_id].join(":")}
        >
          <a href={route(r)} onClick={() => admissionAction("search")}>
            <Identity row={r} showUnit={units} />
          </a>
          <Actions row={r} />
        </section>
      ))}
      <div className="ac-line">
        {offset > 0 && (
          <button onClick={() => change(q, units, offset - 20)}>
            이전 20개
          </button>
        )}
        {data?.length === 20 && (
          <button onClick={() => change(q, units, offset + 20)}>
            다음 20개
          </button>
        )}
      </div>
    </>
  );
}

function UnitView({ id }: { id: string }) {
  const { year } = useScope();
  const { data, status } = useRpc<Unit>("unit_detail", {
    p_unit_id: id,
    p_year: year,
  });
  const params = useSearchParams();
  const [selected, choose] = useState(params.get("tab") === "outcomes" ? "입결" : "");
  if (!data)
    return (
      <>
        {status}
        <a href="/admissions/search/?kind=unit">모집단위 다시 찾기</a>
      </>
    );
  const active = selected || (data.tracks.length ? "수시" : "입결");
  const tracks = data.tracks.filter(
    (x) =>
      x.phase === active ||
      (!["수시", "정시"].includes(x.phase) && active === "수시"),
  );
  const main = tracks.filter((x) => !x.special),
    special = tracks.filter((x) => x.special);
  return (
    <>
      <a href={route({ ...data, unit_id: null })}>
        ← {data.name} · 학년도 변경
      </a>
      <section>
        <Identity row={data} showUnit />
        <ScorePanel row={data} />
      </section>
      <Tabs items={["수시", "정시", "입결"]} active={active} choose={choose} />
      {active === "입결" ? (
        <Outcomes id={id} />
      ) : (
        <>
          {!tracks.length && (
            <section>
              선택한 학년도의 {active} 자료를 아직 확보하지 못했습니다.
            </section>
          )}
          {main.map((t) => (
            <TrackCard key={t.id} item={t} />
          ))}
          {special.length > 0 && (
            <details>
              <summary>특별전형 {special.length}개</summary>
              {special.map((t) => (
                <TrackCard key={t.id} item={t} />
              ))}
            </details>
          )}
        </>
      )}
      <Actions row={data} />
      <LabLinks id={data.university_id} />
    </>
  );
}
function TrackCard({ item: t }: { item: Track }) {
  const fields =
    t.phase === "정시"
      ? [
          "모집군",
          "영역별 반영",
          "선택과목 조건",
          "가산점",
          "영어·한국사",
          "지원 자격",
        ]
      : ["지원 자격", "전형 요소", "학생부 반영", "수능최저", "전형 일정"];
  return (
    <section>
      <p>
        {t.phase} · {t.category} · {t.kind}
      </p>
      <div className="ac-line">
        <h3>{t.name}</h3>
        <strong>모집인원 {t.quota == null ? "미확보" : t.quota + "명"}</strong>
      </div>
      <dl>
        {Object.entries(t.details).map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p>
        {fields.filter((k) => !(k in t.details)).join(" · ")}{" "}
        {fields.some((k) => !(k in t.details)) && "미확보"}
      </p>
      <Source
        title={"공식 출처" + (t.page ? " · " + t.page + "쪽" : "")}
        url={t.url}
      />
      <p>
        {t.published_on && "발표 " + t.published_on}{" "}
        {t.checked_on && "확인 " + t.checked_on}
      </p>
    </section>
  );
}
