// Check only the static client. Server authorization is separate.
for (const gate of ["APP96_QA", "APP96_GOALS", "APP96_M9", "APP96_ADMISSIONS", "WRONG_NOTE_ENABLED"]) {
  const key = "NEXT_PUBLIC_" + gate;
  if (process.env[key] !== "true") throw new Error("Missing release flag " + key);
}
const host = process.env.NEXT_PUBLIC_APP96_PRIVATE_ORIGIN;
const mode = process.env.APP96_BUILD_MODE;
if (mode === "private-qa") {
  if (host !== "https://app96-qa.legendstudy.com" || process.env.M9_QA_PDF_ORIGIN !== host)
    throw new Error("Private APP96 host and PDF origin must match");
} else if (mode !== "release" || host || process.env.M9_QA_PDF_ORIGIN) {
  throw new Error("Use private-qa or a release configuration without preview hosts");
}
if (process.env.NEXT_PUBLIC_AUTH_PREVIEW_ORIGIN || process.env.NEXT_PUBLIC_AUTH_PREVIEW_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_LOCAL_QA_ENABLED === "true" ||
    process.env.NEXT_PUBLIC_SUPABASE_URL !== "https://stlhijzpjfgwwdgunlsd.supabase.co" ||
    !/^sb_publishable_[A-Za-z0-9_-]+$/.test(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || ""))
  throw new Error("Check the existing public client configuration");
console.log("APP96", mode, "client flags enabled. Verify server policy independently.");
