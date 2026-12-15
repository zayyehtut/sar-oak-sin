import test from "node:test";
import assert from "node:assert/strict";
import opscheck from "../infra/functions/opscheck.ts";

test("opscheck fails closed (503) when OPS_CHECK_TOKEN is unset or blank", async () => {
  const prevToken = process.env.OPS_CHECK_TOKEN;
  try {
    delete process.env.OPS_CHECK_TOKEN;
    const resUnset = await opscheck(new Request("https://example.test/opscheck"));
    assert.equal(resUnset.status, 503);

    process.env.OPS_CHECK_TOKEN = "   ";
    const resBlank = await opscheck(new Request("https://example.test/opscheck"));
    assert.equal(resBlank.status, 503);
  } finally {
    if (prevToken === undefined) delete process.env.OPS_CHECK_TOKEN;
    else process.env.OPS_CHECK_TOKEN = prevToken;
  }
});

test("opscheck rejects missing or wrong bearer token with 401", async () => {
  const prevToken = process.env.OPS_CHECK_TOKEN;
  try {
    process.env.OPS_CHECK_TOKEN = "super-secret-opscheck-token";

    const resNoHeader = await opscheck(new Request("https://example.test/opscheck"));
    assert.equal(resNoHeader.status, 401);

    const resWrongToken = await opscheck(
      new Request("https://example.test/opscheck", {
        headers: { Authorization: "Bearer wrong-token" },
      })
    );
    assert.equal(resWrongToken.status, 401);

    const resWrongLength = await opscheck(
      new Request("https://example.test/opscheck", {
        headers: { Authorization: "Bearer short" },
      })
    );
    assert.equal(resWrongLength.status, 401);
  } finally {
    if (prevToken === undefined) delete process.env.OPS_CHECK_TOKEN;
    else process.env.OPS_CHECK_TOKEN = prevToken;
  }
});

test("opscheck returns 200 with metadata on exact valid bearer token", async () => {
  const prevToken = process.env.OPS_CHECK_TOKEN;
  const prevBranch = process.env.NEON_BRANCH;
  try {
    process.env.OPS_CHECK_TOKEN = "super-secret-opscheck-token";
    process.env.NEON_BRANCH = "production";

    const resOk = await opscheck(
      new Request("https://example.test/opscheck", {
        headers: { Authorization: "Bearer super-secret-opscheck-token" },
      })
    );
    assert.equal(resOk.status, 200);
    const body = await resOk.json();
    assert.equal(body.ok, true);
    assert.equal(body.service, "sar-oak-sin");
    assert.equal(body.branch, "production");
  } finally {
    if (prevToken === undefined) delete process.env.OPS_CHECK_TOKEN;
    else process.env.OPS_CHECK_TOKEN = prevToken;
    if (prevBranch === undefined) delete process.env.NEON_BRANCH;
    else process.env.NEON_BRANCH = prevBranch;
  }
});
