import type { MathEnvironment } from "../../../src/lib/math-release/server/transport";
import { boundedBody } from "../../../src/lib/math-release/server/request";
import { legendStudySupabaseUrl } from "../../../src/lib/auth-config";

// Keep temporary resolver targets off the client. Only public, active registry
// papers can be delivered. Never accept a caller-provided URL or storage path.
export async function onRequestPost({
  request,
  env,
}: {
  request: Request;
  env: MathEnvironment & { M9_QA_PDF_ORIGIN?: string };
}) {
  const fail = (status: number) =>
    new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  const host = new URL(request.url).origin;
  const preview = host !== "https://lab.legendstudy.com";
  if (
    request.headers.get("origin") !== host ||
    (preview &&
      (!host.startsWith("https://") || host !== env.M9_QA_PDF_ORIGIN)) ||
    env.MATH_SUPABASE_URL !== legendStudySupabaseUrl ||
    !env.MATH_SUPABASE_PUBLISHABLE_KEY
  )
    return fail(403);
  const Authorization = request.headers.get("Authorization");
  if (!Authorization?.startsWith("Bearer ")) return fail(401);
  const headers = {
    Authorization,
    apikey: env.MATH_SUPABASE_PUBLISHABLE_KEY,
    "Content-Type": "application/json",
  };
  try {
    const { id } = JSON.parse(
      new TextDecoder().decode(await boundedBody(request, 256)),
    );
    if (
      typeof id !== "string" ||
      !/^([a-f0-9]{8}-)([a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)
    )
      return fail(400);
    // Workers only supports manual or follow. Reject redirects at each .ok check.
    const api = (path: string, init: RequestInit = {}) =>
      fetch(legendStudySupabaseUrl + path, {
        ...init,
        headers,
        redirect: "manual",
        signal: AbortSignal.timeout(20000),
      });
    if (!(await api("/auth/v1/user")).ok) return fail(401);
    // Private preview only. No wildcard, alternate origin, guest or service-key path.
    if (preview) {
      const gate = await api("/rest/v1/rpc/app96_m9_pdf_allowed", {
        method: "POST",
        body: JSON.stringify({ p_resource: id }),
      });
      if (!gate.ok || (await gate.json()) !== true) return fail(403);
    }
    const registry = await api(
      "/rest/v1/resources?select=id&is_active=eq.true&resource_type=in.(question,answer_explanation)&id=eq." +
        id,
    );
    if (!registry.ok || (await registry.json())[0]?.id !== id) return fail(404);
    const resolved = await api("/functions/v1/resource-resolver", {
      method: "POST",
      body: JSON.stringify({ resource_id: id }),
    });
    const r = await resolved.json();
    if (
      !resolved.ok ||
      r?.status !== "resolved" ||
      r.kind !== "pdf" ||
      r.resource_id !== id
    )
      return fail(404);
    const url = new URL(r.target);
    if (
      url.origin !== "https://blog.kakaocdn.net" ||
      !/^\/dna\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\//.test(url.pathname) ||
      url.username ||
      url.password ||
      url.hash
    )
      return fail(403);
    const pdf = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(25000),
    });
    if (!pdf.ok || Number(pdf.headers.get("content-length")) > 33554432)
      return fail(502);
    const bytes = await boundedBody(pdf, 33554432);
    if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-")
      return fail(502);
    return new Response(bytes.slice().buffer, {
      headers: {
        "Content-Type": "application/pdf",
        "Cache-Control": "private,no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "attachment",
      },
    });
  } catch {
    return fail(502);
  }
}
