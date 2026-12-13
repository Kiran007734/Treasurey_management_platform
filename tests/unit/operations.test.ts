import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fail } from "../../src/server/api/response";
import { logger } from "../../src/server/logger/logger";
import { recentFailure } from "../../src/server/monitoring/signals";
import { onRequestError } from "../../src/instrumentation";

test("server errors signal failures without leaking request or exception metadata", () => {
  const marker = randomUUID();
  const previous = console.error;
  const logs: string[] = [];
  try {
    console.error = (line) => logs.push(line);
    assert.equal(fail(new Error(marker), 400).status, 400);
    assert.equal(recentFailure("application"), false);
    assert.equal(fail(new Error(marker), 503).status, 503);
    assert.equal(recentFailure("application"), true);
    onRequestError();
    logger.error("job.failed", {
      error: marker,
      userId: marker,
      metadata: { key: marker },
      attempts: 2,
      terminal: true,
      jobType: "EMAIL",
    });
    assert.equal(logs.length, 2);
    assert.ok(!logs.join("").includes(marker));
    assert.equal(JSON.parse(logs[0]).kind, "application");
    assert.equal(JSON.parse(logs[1]).attempts, 2);
  } finally {
    console.error = previous;
  }
});
