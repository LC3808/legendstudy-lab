import { useCallback } from "react";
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
}: {
  api: API;
  exam: string;
  subject: string;
  explanation?: boolean;
  pin?: { id: string; digest: string; page: number; question: string };
  onVerified?: () => void;
}) {
  const idPin = pin?.id,
    digest = pin?.digest;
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
    const actual = await hashPdf(bytes);
    if (idPin !== undefined) {
      if (actual !== digest) throw Error("PDF_CHANGED");
      await api.check();
      onVerified?.();
    }
    return bytes;
  }, [api, exam, subject, explanation, idPin, digest, onVerified]);
  return (
    <MaterialPdfViewer
      load={load}
      jumpPage={pin?.page}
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
