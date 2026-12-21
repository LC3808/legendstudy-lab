import type { SupabaseClient } from "@supabase/supabase-js";
export type Fields = Record<string, unknown>;
export type API = ReturnType<typeof service>;
export const wrongEnabled =
  process.env.NEXT_PUBLIC_WRONG_NOTE_ENABLED === "true";
export function service(client: SupabaseClient, owner: string) {
  const ids = new Map<string, string>();
  function request(payload: unknown) {
    const key = JSON.stringify(payload);
    if (!ids.has(key)) ids.set(key, crypto.randomUUID());
    return ids.get(key)!;
  }
  async function check() {
    if (
      !owner ||
      (await client.auth.getSession()).data.session?.user.id !== owner
    )
      throw Error("계정이 바뀌었어요. 다시 로그인해 주세요.");
  }
  async function rpc<T>(name: string, args: Fields = {}): Promise<T> {
    await check();
    const { data, error } = await client.rpc(name, args);
    await check();
    if (error)
      throw Error(
        /revision|conflict/i.test(error.message)
          ? "기록이 변경됐어요. 새로고침 후 확인해 주세요."
          : "요청을 완료하지 못했어요. 입력값과 연결을 확인해 주세요.",
      );
    return data;
  }
  return { client, owner, check, rpc, request };
}
export function shortTitle(title: string) {
  return (
    title
      .replace(/^\s*\[\d{4}년.*?시행\]\s*/, "")
      .replace(/\s*[-–—:]\s*(문제|정답|해설|등급컷).*$/, "")
      .trim() || title
  );
}
export type Paper = {
  exam_subject_id: string;
  paper_variant: string;
  answer_key_version_id: string;
  grade_cutoff_version_id: string | null;
  scoring_version: string;
  question_count: number;
  max_score: number;
  exam: string;
  title: string;
  subject: string;
  category?: string;
  year: number;
  grade: number;
  date: string;
  type: string;
  month: number;
};
type Meta = {
  id: string;
  content_item_id: string;
  raw_subject_label: string;
  subjects: { name: string; category: string } | null;
  exams: {
    year: number;
    academic_year: number;
    grade_level: number;
    exam_month: number;
    exam_date: string;
    exam_type: string;
    content_items: { title: string };
  };
};
export async function catalog({ client }: API, key?: string) {
  const papers: Paper[] = [];
  for (let i = 0; ; i += 500) {
    const query = client
      .from("mock_exam_scoring_availability_v3")
      .select("*")
      .eq("availability", "scoring_available");
    if (key) query.eq("answer_key_version_id", key);
    const { data, error } = await query
      .order("exam_subject_id")
      .order("paper_variant")
      .range(i, i + 499);
    if (error) throw error;
    papers.push(...data.filter((p) => !p.paper_variant.includes("짝수형")));
    if (data.length < 500) break;
  }
  const ids = [...new Set(papers.map((p) => p.exam_subject_id))];
  const meta = new Map<string, Meta>();
  for (let i = 0; i < ids.length; i += 400)
    await Promise.all(
      Array.from({ length: 8 }, async (_, j) => {
        const batch = ids.slice(i + j * 50, i + j * 50 + 50);
        if (!batch.length) return;
        const { data, error } = await client
          .from("exam_subjects")
          .select(
            "id,content_item_id,raw_subject_label,subjects(name,category),exams(year,academic_year,grade_level,exam_month,exam_date,exam_type,content_items(title))",
          )
          .in("id", batch)
          .returns<Meta[]>();
        if (error) throw error;
        data.forEach((row) => meta.set(row.id, row));
      }),
    );
  return papers
    .flatMap((p) => {
      const m = meta.get(p.exam_subject_id),
        e = m?.exams;
      if (!m || !e?.content_items?.title) return [];
      return [
        {
          ...p,
          exam: m.content_item_id,
          title: shortTitle(e.content_items.title),
          category: m.subjects?.category,
          subject: m.subjects?.name || m.raw_subject_label,
          year: e.academic_year ?? e.year,
          grade: e.grade_level,
          date:
            e.exam_date || [e.year, e.exam_month].filter(Boolean).join(". "),
          month: e.exam_month,
          type: e.exam_type,
        },
      ];
    })
    .sort(
      (a, b) =>
        b.year - a.year ||
        b.month - a.month ||
        a.subject.localeCompare(b.subject, "ko"),
    );
}
export type RecordRow = {
  id: string;
  revision: number;
  attempt_id?: string;
  exam_id: string;
  exam_title: string;
  subject_label: string;
  exam_subject_id: string;
  paper_variant: string;
  raw_score: number | null;
  max_score: number;
  student_grade?: number;
  system_grade?: number;
  system_grade_worst?: number;
  grade_kind: string;
  actual_grade?: number;
  grade_best?: number;
  grade_worst?: number;
  submitted_at: string;
  year: number;
  grade_level: number;
};
export function grade(r: RecordRow) {
  const n = r.student_grade ?? r.actual_grade ?? r.system_grade ?? r.grade_best,
    w = r.system_grade_worst ?? r.grade_worst;
  if (!n) return "—";
  if (r.student_grade) return n + "등급 · 직접 입력";
  return (
    (r.grade_kind === "estimated" ? "예상 " : "") +
    n +
    (w && w !== n ? "~" + w : "") +
    "등급" +
    (r.grade_kind === "confirmed" ? " · 확정" : "")
  );
}
export async function history(api: API) {
  const manual = await api.rpc<RecordRow[]>("list_own_manual_scores", {
    p_owner: api.owner,
  });
  const rows: RecordRow[] = [];
  for (;;) {
    const last = rows.at(-1);
    const part: RecordRow[] = await api.rpc("list_own_mock_results", {
      p_limit: 20,
      p_before_at: last?.submitted_at ?? null,
      p_before_id: last?.attempt_id ?? null,
      p_year: null,
      p_grade_level: null,
      p_subject_id: null,
      p_attempt_id: null,
    });
    rows.push(...part.slice(0, 20));
    if (part.length < 20) break;
    if (last && last.attempt_id === rows.at(-1)?.attempt_id) throw Error();
  }
  return [...rows, ...manual].sort(
    (a, b) => Date.parse(b.submitted_at) - Date.parse(a.submitted_at),
  );
}
