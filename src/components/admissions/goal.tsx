import { useEffect, useRef, useState } from "react";
import { admissionAction, scoreEnabled } from "./score-data";
import { assertOwner } from "@/lib/my/data";
import { useAuth } from "../auth-context";
import {
  goalError,
  rpc,
  type Goal,
  type Row,
  type Unit,
  type Uni,
} from "./model";
import { Year, useScope, useRpc } from "./shared";
export function GoalEditor({
  row,
  goal,
  close,
}: {
  row: Row;
  goal?: Goal;
  close: () => void;
}) {
  const { data, owner, refresh } = useScope();
  const { client } = useAuth();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  const [id] = useState(() => goal?.id ?? crypto.randomUUID());
  const [year, setYear] = useState(row.year),
    [campus, setCampus] = useState(row.campus_id || ""),
    [unit, setUnit] = useState(row.unit_id || ""),
    [manual, setManual] = useState(row.manual_unit || ""),
    [tracks, setTracks] = useState(goal?.track_ids ?? []);
  const [q, query] = useState(""),
    [offset, turn] = useState(0),
    [message, warn] = useState(""),
    [busy, wait] = useState(false);
  const [choice, choose] = useState(row.unit || "");
  const base = { p_university_id: row.university_id, p_year: year };
  const options = useRpc<{units:string[]}>("score",scoreEnabled && !unit ? {
    p_request:{action:"units",university_id:row.university_id,year,campus_id:campus||undefined}
  }:null);
  const matching = options.data?.units?.filter(name=>name.includes(manual.trim())) ?? [];
  const drafts=useRef(new Map<number,string>());
  const uni = useRpc<Uni>("university_detail", base);
  const list = useRpc<Row[]>("search", {
    ...base,
    p_units: true,
    p_query: q,
    p_offset: offset,
    p_campus_id: campus || null,
  });
  const detail = useRpc<Unit>(
    "unit_detail",
    unit ? { p_unit_id: unit, p_year: year } : null,
  );
  function clear() {
    if (unit || tracks.length)
      warn(
        "모집단위와 전형을 다시 선택해 주세요. 이전 선택은 " +
          choice +
          "입니다.",
      );
    setUnit("");
    setTracks([]);
    choose("");
    turn(0);
  }
  async function save(remove: boolean) {
    if (!owner || !client || !data || busy) return;
    const conflict = goalError(data.goals, goal?.id)(
      row.university_id,
      year,
      campus,
      unit,
      manual,
      tracks,
    );
    if (!remove && conflict) return warn(conflict);
    if (
      remove &&
      !confirm("이 목표만 삭제할까요? 관심 대학과 실제 지원 기록은 유지됩니다.")
    )
      return;
    wait(true);
    try {
      await assertOwner(client, owner);
      const ref = { p_id: id, p_expected: goal?.revision ?? 0 };
      if (remove) await rpc(client, "goal_delete", ref);
      else
        await rpc(client, "goal_save", {
          ...ref,
          ...base,
          p_campus_id: campus || null,
          p_unit_id: unit || null,
          p_manual_unit: unit ? null : manual.trim() || null,
          p_track_ids: tracks,
        });
      await assertOwner(client, owner);
      if (!remove && !goal) admissionAction("goal_save");
      refresh();
      close();
    } catch (e) {
      const m = String(e);
      warn(
        m.includes("REVISION_CONFLICT")
          ? "다른 기기에서 변경했습니다. 닫고 최신 목표를 확인해 주세요."
          : m.includes("GOAL_DUPLICATE")
            ? "이미 등록한 목표입니다. 나의 입시에서 편집해 주세요."
            : m.includes("GOAL_LIMIT")
              ? "목표 대학 20개 또는 모집단위 40개 한도에 도달했습니다."
              : "저장하지 못했습니다. 선택을 확인하고 다시 시도해 주세요.",
      );
      refresh();
    } finally {
      wait(false);
    }
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby="goal-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save(false);
        }}
      >
        <h2 id="goal-title">
          {row.name} · 목표 {goal ? "편집" : "추가"}
        </h2>
        <fieldset disabled={busy}>
          <Year
            year={year}
            onChange={(n) => {
              drafts.current.set(year,manual);
              setManual(drafts.current.get(n)??"");
              setCampus("");
              setYear(n);
              clear();
            }}
          />
          {uni.status}
          <label>
            캠퍼스
            <select
              value={campus}
              onChange={(e) => {
                setCampus(e.target.value);
                clear();
              }}
            >
              <option value="">미선택</option>
              {uni.data?.campuses.map((c) => (
                <option key={c.campus_id} value={c.campus_id}>
                  {c.campus}
                </option>
              ))}
            </select>
          </label>
          <label>
            모집단위 검색
            <input
              value={q}
              onChange={(e) => {
                query(e.target.value);
                turn(0);
              }}
              maxLength={60}
            />
          </label>
          {list.status}
          <label>
            모집단위
            <select
              value={unit}
              onChange={(e) => {
                const sel = list.data?.find(
                  (x) => x.unit_id === e.target.value,
                );
                setUnit(e.target.value);
                choose(sel?.unit || "");
                if (sel) setCampus(sel.campus_id || "");
                setTracks([]);
                warn("");
              }}
            >
              <option value="">학과 미정 또는 직접 입력</option>
              {unit && !list.data?.some((x) => x.unit_id === unit) && (
                <option value={unit}>{choice}</option>
              )}
              {list.data?.map((x) => (
                <option key={x.unit_id} value={x.unit_id!}>
                  {x.unit} · {x.campus || "캠퍼스 미확인"}
                </option>
              ))}
            </select>
          </label>
          <div className="ac-line">
            {offset > 0 && (
              <button type="button" onClick={() => turn(offset - 20)}>
                이전 목록
              </button>
            )}
            {list.data?.length === 20 && (
              <button type="button" onClick={() => turn(offset + 20)}>
                다음 목록
              </button>
            )}
          </div>
          {!unit ? (
            <>
            <label>
              모집단위 이름 입력 (선택)
              <input
                value={manual}
                onChange={(e) => setManual(e.target.value)}
                maxLength={120}
              />
            </label>
            {!!options.data?.units?.length && <>
              <p>{year===2028?"시행계획 기준 · 변경될 수 있어요.":"학과명을 선택한 뒤 전형을 확인하세요."}</p>
              {matching.includes(manual.trim()) ? <p>분석 자료와 이름이 일치해요. 캠퍼스와 전형은 대학 공지에서 확인하세요.</p> :
               !matching.length ? <p>일치하는 분석 자료가 없어요. 입력한 이름은 그대로 저장할 수 있어요.</p> :
               <>
                {matching.length>6 && <p>분석 가능한 모집단위 {matching.length}개 · 이름을 입력하면 좁혀져요.</p>}
                <div className="ac-line">{matching.slice(0,6).map(name=>
                  <button key={name} type="button" onClick={()=>setManual(name)}>{name}</button>)}</div>
               </>}
            </>}
            </>
          ) : (
            <>
              {detail.status}
              <h3>관심 전형 · 최대 5개</h3>
              {detail.data && !detail.data.tracks.length && (
                <p>해당 학년도 전형 정보가 아직 없습니다.</p>
              )}
              {detail.data?.tracks.map((t) => (
                <label key={t.id}>
                  <input
                    type="checkbox"
                    checked={tracks.includes(t.id)}
                    disabled={tracks.length >= 5 && !tracks.includes(t.id)}
                    onChange={(e) =>
                      setTracks(
                        e.target.checked
                          ? [...tracks, t.id]
                          : tracks.filter((x) => x !== t.id),
                      )
                    }
                  />
                  {t.phase} · {t.name}
                </label>
              ))}
            </>
          )}
          {message && (
            <p role="alert">
              {message} <a href="/admissions/my/">목표 관리</a>
            </p>
          )}
          <div className="ac-line">
            <button
              type="submit"
              className="ac-primary"
              disabled={!!unit && !detail.data}
            >
              저장
            </button>
            <button type="button" onClick={close}>
              취소
            </button>
            {goal && (
              <button type="button" onClick={() => save(true)}>
                목표 삭제
              </button>
            )}
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}
