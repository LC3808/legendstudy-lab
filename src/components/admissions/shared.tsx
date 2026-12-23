import { useState, useEffect, createContext, useContext } from "react";
import { useAuth } from "../auth-context";
import { rpc, type Row, type Goal, type Overview } from "./model";
import { DataStatus } from "../my/owner-data";
import { publicCatalog } from "@/lib/essay-runtime/public-discovery";
import { UniversityLogo } from "../university-identity";
import logos from "@/data/university-logos.json";

export const Scope = createContext<{
  year: number;
  data?: Overview;
  owner?: string;
  edit: (r: Row, g?: Goal) => void;
  star: (row: Row) => void;
  busy: boolean;
  refresh: () => void;
} | null>(null);
export const useScope = () => useContext(Scope)!;
export function useRpc<T>(name: string, args: Record<string, unknown> | null) {
  const { client } = useAuth();
  const [nonce, reload] = useState(0);
  const key = JSON.stringify({ name, args, nonce });
  const [result, set] = useState<{ key: string; data?: T }>();
  useEffect(() => {
    let active = true;
    const req = JSON.parse(key);
    if (req.args !== null) {
      const load = async () => {
        try {
          if (!client) throw Error();
          const data = await rpc<T>(client, req.name, req.args);
          if (active) set({ key, data });
        } catch {
          if (active) set({ key });
        }
      };
      void load();
    }
    return () => {
      active = false;
    };
  }, [key, client]);
  const data = result?.key === key ? result.data : undefined;
  return {
    data,
    status:
      args === null || data ? null : (
        <DataStatus
          error={result?.key === key}
          reload={() => reload((n) => n + 1)}
        />
      ),
  };
}
export function Year({
  year,
  onChange,
}: {
  year: number;
  onChange: (n: number) => void;
}) {
  return (
    <label>
      대입학년도{" "}
      <select value={year} onChange={(e) => onChange(Number(e.target.value))}>
        {Array.from(
          { length: Math.max(2030, year) - 2022 },
          (_, i) => 2023 + i,
        ).map((y) => (
          <option key={y} value={y}>
            {y}학년도
          </option>
        ))}
      </select>
    </label>
  );
}
export function Tabs({
  items,
  active,
  choose,
}: {
  items: string[];
  active: string;
  choose: (x: string) => void;
}) {
  return (
    <div className="ac-tabs">
      {items.map((x) => (
        <button
          type="button"
          key={x}
          aria-pressed={x === active}
          onClick={() => choose(x)}
        >
          {x}
        </button>
      ))}
    </div>
  );
}
export function Source({ url, title }: { url?: string; title: string }) {
  return url && /^https?:\/\//.test(url) ? (
    <a target="_blank" rel="noopener noreferrer" href={url}>
      {title} ↗
    </a>
  ) : null;
}
export function Identity({
  row,
  showUnit = false,
}: {
  row: Row;
  showUnit?: boolean;
}) {
  const u = publicCatalog.universities.find(
    (x) => x.universityId === row.university_id,
  );
  const campus =
    row.campus || (row.campus_state === "unknown" ? "캠퍼스 미확인" : "");
  return (
    <div className="ac-brand">
      <span aria-hidden="true">
        {u && Object.hasOwn(logos, u.sourceUniversityId) ? (
          <UniversityLogo university={u} />
        ) : (
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          >
            <path d="M2 9L12 3L22 9ZM5 11V19M10 11V19M14 11V19M19 11V19M2 21H22" />
          </svg>
        )}
      </span>
      <div>
        <strong>{showUnit && row.unit ? row.unit : row.name}</strong>
        <p>
          {[
            showUnit && row.unit ? row.name : "",
            campus,
            row.region,
            showUnit ? row.year + "학년도" : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
    </div>
  );
}
export function Actions({ row }: { row: Row }) {
  const { data, owner, star, edit, busy } = useScope();
  const selected = !!data?.interests.some(
    (x) => x.university_id === row.university_id,
  );
  return (
    <div className="ac-line">
      <button
        aria-label={row.name + " 관심 대학"}
        aria-pressed={selected}
        disabled={busy || (!!owner && !data)}
        onClick={() => star(row)}
      >
        {selected ? "★" : "☆"} 관심
      </button>
      <button
        className="ac-primary"
        disabled={!!owner && !data}
        onClick={() => edit(row)}
      >
        목표 추가
      </button>
    </div>
  );
}
export function route(r: Row) {
  return r.unit_id
    ? "/admissions/unit/?id=" +
        encodeURIComponent(r.unit_id) +
        "&year=" +
        r.year
    : "/admissions/university/?id=" +
        encodeURIComponent(r.university_id) +
        "&year=" +
        r.year +
        (r.campus_id ? "&campus=" + encodeURIComponent(r.campus_id) : "");
}
export function LabLinks({ id }: { id?: string }) {
  const { client } = useAuth();
  const [ready, set] = useState("");
  const u = publicCatalog.universities.find((x) => x.universityId === id);
  useEffect(() => {
    if (!client || !id || !u) return;
    let active = true;
    void client
      .from("essay_questions")
      .select("id,essay_exams!inner(university_id)")
      .eq("is_published", true)
      .eq("essay_exams.university_id", id)
      .eq("essay_exams.is_active", true)
      .eq("essay_exams.verification_status", "verified")
      .limit(1)
      .then(({ data, error }) => {
        if (active && !error && data?.length) set(id);
      });
    return () => {
      active = false;
    };
  }, [id, u, client]);
  return (
    <div className="ac-line">
      <a href="/score-analysis/">내신 성적 확인</a>
      <a href="/exam-analysis/">수능·모의고사 성적 확인</a>
      {u && id === ready && (
        <a href={"/essay-lab/universities/" + u.sourceUniversityId + "/"}>
          논술 준비
        </a>
      )}
    </div>
  );
}
