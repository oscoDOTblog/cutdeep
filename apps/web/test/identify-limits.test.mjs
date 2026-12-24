import assert from "node:assert/strict";
import { test } from "node:test";
import { callerAddress, createRateLimiter, readLimited, scansPerMinute } from "../app/lib/identify-limits.ts";

test("each caller has its own limit, which resets after a minute", () => {
  let time = 1_000_000;
  const wait = createRateLimiter(2, () => time);
  assert.deepEqual([wait("a"), wait("a")], [0, 0]);
  time += 20_000;
  assert.equal(wait("a"), 40);
  assert.equal(wait("b"), 0);
  time += 40_000;
  assert.equal(wait("a"), 0);
});

test("a caller cannot change its address with a forwarded header", () => {
  assert.equal(callerAddress(new Headers({ "x-forwarded-for": "1.1.1.1, 203.0.113.9" })), "203.0.113.9");
  assert.equal(callerAddress(new Headers()), "unknown");
});

test("an invalid limit falls back to the default", () => {
  assert.deepEqual(["12", "", "0", "-1", "abc", undefined].map(scansPerMinute), [12, 30, 30, 30, 30, 30]);
});

test("a body without a declared size stops at the limit", async () => {
  let sent = 0;
  const upload = (chunks) => new Request("http://localhost", {
    method: "POST",
    duplex: "half",
    body: new ReadableStream({
      pull(controller) {
        if (sent === chunks) return controller.close();
        sent++;
        controller.enqueue(new Uint8Array(10));
      },
    }),
  });
  assert.equal(await readLimited(upload(1000), 50), null);
  assert.ok(sent < 20);
  sent = 0;
  assert.equal((await readLimited(upload(5), 50)).size, 50);
});
