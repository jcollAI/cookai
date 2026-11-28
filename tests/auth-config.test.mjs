import test from "node:test";
import assert from "node:assert/strict";
import { authConfig } from "../api/auth-config.js";

test("auth is enabled only for a Supabase HTTPS project and a publishable key", () => {
  const vars = {
    COOKAI_SUPABASE_URL: "https://previewproject.supabase.co/",
    COOKAI_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_not_for_clients",
  };
  assert.deepEqual(authConfig(vars), {
    enabled: true,
    url: "https://previewproject.supabase.co",
    key: "sb_publishable_example",
  });
  assert.deepEqual(
    authConfig({
      ...vars,
      COOKAI_SUPABASE_PUBLISHABLE_KEY: "sb_secret_example",
    }),
    { enabled: false },
  );
  assert.deepEqual(
    authConfig({ ...vars, COOKAI_SUPABASE_URL: "https://supabase.co.example" }),
    { enabled: false },
  );
  assert.deepEqual(authConfig({}), { enabled: false });
});
