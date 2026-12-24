// Offline build preflight only. Never load a real client configuration.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

const check = fileURLToPath(new URL("./check-app96.mjs", import.meta.url));
const gates = ["APP96_QA", "APP96_GOALS", "APP96_M9", "APP96_ADMISSIONS", "WRONG_NOTE_ENABLED"];
const host = "https://app96-qa.legendstudy.com";
for (const mode of ["private-qa", "release"]) {
  test(mode + " requires all APP96 flags and the correct PDF origin", () => {
    const run = (override = {}) => spawnSync(process.execPath, [check], {
      env: {
        APP96_BUILD_MODE: mode,
        NEXT_PUBLIC_SUPABASE_URL: "https://stlhijzpjfgwwdgunlsd.supabase.co",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
        ...Object.fromEntries(gates.map(gate => ["NEXT_PUBLIC_" + gate, "true"])),
        ...(mode === "private-qa" ? { NEXT_PUBLIC_APP96_PRIVATE_ORIGIN: host, M9_QA_PDF_ORIGIN: host } : {}),
        ...override,
      },
    }).status;
    assert.equal(run(), 0);
    for (const gate of gates) {
      assert.equal(run({ ["NEXT_PUBLIC_" + gate]: undefined }), 1);
      assert.equal(run({ ["NEXT_PUBLIC_" + gate]: "false" }), 1);
    }
    assert.equal(run({ M9_QA_PDF_ORIGIN: "*" }), 1);
    assert.equal(run({ NEXT_PUBLIC_LOCAL_QA_ENABLED: "true" }), 1);
  });
}
