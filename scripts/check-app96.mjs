// Check only the static client. Server authorization is separate.
for (const gate of ["APP96_QA", "APP96_GOALS", "APP96_M9", "WRONG_NOTE_ENABLED"]) {
  const key = "NEXT_PUBLIC_" + gate;
  if (process.env[key] !== "true") throw new Error("Missing release flag " + key);
}
console.log("APP96 client flags enabled. Verify server policy independently.");
