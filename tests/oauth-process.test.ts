import assert from "node:assert/strict";
import test from "node:test";
import {
  accountStates,
  connectionSteps,
  toolkitRegistration,
} from "../src/data/oauth-process";

test("registration options distinguish per-user OAuth2 from the toolkit's other schemes", () => {
  for (const toolkit of Object.values(toolkitRegistration)) {
    assert.deepEqual(toolkit.managedSchemes, ["OAUTH2"]);
    assert.equal(
      toolkit.toolkitUrl,
      "https://docs.composio.dev/toolkits/" + toolkit.slug,
    );
    assert.ok(
      !toolkit.otherSchemes.some((method) =>
        toolkit.managedSchemes.includes(method),
      ),
    );
  }
  assert.deepEqual(toolkitRegistration["google-drive"].otherSchemes, [
    "S2S_OAUTH2",
  ]);
  assert.deepEqual(toolkitRegistration.notion.otherSchemes, ["API_KEY"]);
  assert.deepEqual(toolkitRegistration.linear.otherSchemes, ["API_KEY"]);
});

test("the example hands consent to the user, checks ACTIVE before use and covers revocation", () => {
  const consent = connectionSteps.findIndex(
    (step) => step.actor === "End user",
  );
  const active = connectionSteps.findIndex((step) =>
    step.title.includes("ACTIVE"),
  );
  assert.ok(consent > 0 && active > consent);
  assert.deepEqual(
    accountStates.map((s) => s.state),
    ["ACTIVE", "EXPIRED", "INACTIVE", "REVOKED"],
  );
  assert.match(accountStates.at(-1)!.body, /best effort/);
});
