import { useCallback, useMemo } from "react";
import type { API } from "./core";
import { MaterialPdfViewer } from "../materials/pdf-viewer";
import { hashPdf } from "@/lib/materials/pdf";
export function Pdf({
  api,
  exam,
  subject,
  explanation = false,
  pin,
  onVerified,
  onUnavailable,
  memory,
  jump,
}: {
  api: API;
  exam: string;
  subject: string;
  explanation?: boolean;
  pin?: {
    id: string;
    digest: string;
    page: number;
    question: string;
    anchorPage?: number;
    box?: number[];
  };
  onUnavailable?: () => void;
  onVerified?: (page: number) => void;
  memory?: Map<string, Uint8Array>;
  jump?: { passage: boolean };
}) {
  const idPin = pin?.id,
    digest = pin?.digest;
  const fixedPage = pin?.anchorPage,
    box = pin?.box;
  const anchor = useMemo(
    () => (fixedPage ? { page: fixedPage, box } : undefined),
    [fixedPage, box],
  );
  const load = useCallback(async () => {
    const { data, error } = await api.client
      .from("resources")
      .select("id,title")
      .eq("content_item_id", exam)
      .eq("exam_subject_id", subject)
      .eq("resource_type", explanation ? "answer_explanation" : "question")
      .eq("is_active", true);
    const files = data?.filter(
      (r) =>
        (idPin === undefined || r.id === idPin) &&
        !r.title.includes("짝수형") &&
        /\.pdf/i.test(r.title),
    );
    if (error) throw Error();
    if (files?.length !== 1) throw Error("PDF_UNAVAILABLE");
    const id = files[0].id;
    await api.check();
    const token = (await api.client.auth.getSession()).data.session
      ?.access_token;
    if (!token) throw Error();
    // Two entries per mounted practice panel. Reauthorize even an in-memory hit.
    const key = [api.owner, id, digest].join(":");
    const cached = memory?.get(key);
    if (cached) {
      if (
        (await api.rpc<boolean>("app96_m9_pdf_allowed", { p_resource: id })) !==
        true
      )
        throw Error("PDF_DENIED");
      return cached;
    }
    const response = await fetch("/api/materials/exam-paper", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ id }),
      redirect: "error",
    });
    if (!response.ok) throw Error([403,404,410].includes(response.status) ? "PDF_UNAVAILABLE" : "PDF_LOAD");
    const bytes = new Uint8Array(await response.arrayBuffer());
    const actual = await hashPdf(bytes);
    if (idPin !== undefined) {
      if (actual !== digest) throw Error("PDF_CHANGED");
      await api.check();
      if (memory) {
        for (const old of memory.keys()) {
          if (memory.size < 2) break;
          memory.delete(old);
        }
        memory.set(key, bytes);
      }
    }
    return bytes;
  }, [api, exam, subject, explanation, idPin, digest, memory]);
  return (
    <MaterialPdfViewer
      load={load}
      jumpPage={pin?.page}
      jump={jump}
      anchor={anchor}
      onRendered={onVerified}
      onUnavailable={onUnavailable}
      positionKey={[
        "lab",
        api.owner,
        exam,
        subject,
        explanation,
        ...(pin ? [pin.id, pin.digest, pin.question] : []),
      ].join(":")}
    />
  );
}
