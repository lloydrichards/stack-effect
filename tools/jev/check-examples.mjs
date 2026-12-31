import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { automatic, manifest, planFile } from "./automatic.mjs";
import { eligible, questions, review, selectRules } from "./review.mjs";
import { currentRevision } from "./revision.mjs";

const checkRevisions = async () => {
  const env = {
    PR_NUMBER: "1",
    HEAD_SHA: "head",
    BASE: "base",
    BASE_REF: "main",
  };

  const data = {
    state: "open",
    head: { sha: "head" },
    base: { sha: "next", ref: "main" },
  };

  const github = {
    rest: {
      pulls: { get: async () => ({ data }) },
      repos: {
        compareCommitsWithBasehead: async ({ basehead }) => ({
          data: {
            merge_base_commit: {
              sha: basehead === "rewritten...head" ? "other" : "common",
            },
          },
        }),
      },
    },
  };

  const current = (eventName = "workflow_run") =>
    currentRevision(github, { eventName }, env);

  assert.ok(await current());
  assert.ok(!(await current("workflow_dispatch")));
  data.base.sha = "rewritten";
  assert.ok(!(await current()));
  data.base.sha = "base";
  assert.ok(await current("workflow_dispatch"));
  data.base.ref = "other";
  assert.ok(!(await current()));
  data.base.ref = "main";
  data.head.sha = "new";
  assert.ok(!(await current()));
};

export const checkAdvisory = async (dir) => {
  await checkRevisions();
  const path = "packages/demo/src/Example.ts";

  const text = [
    "const unchanged = () => 1;",
    "const load = Effect.fn('load')(",
    "  function* () {",
    "    // Fetch the record",
    "    return yield* fetchRecord();",
    "  },",
    "  Effect.mapError(toError),",
    ");",
  ].join("\n");

  assert.ok(eligible(path));
  assert.ok(eligible("apps/docs/app/example.tsx"));

  for (const excluded of [
    "apps/cli/e2e/fixtures/example.ts",
    "packages/demo/src/example.fixture.ts",
    "packages/demo/src/generated/example.ts",
    "catalogs/official/templates/pkg/src/example.ts",
    "packages/demo/src/example.d.ts",
  ])
    assert.ok(!eligible(excluded));

  const all = selectRules();
  assert.ok(all.every((rule) => rule.message));
  assert.equal(new Set(all.map((r) => r.id)).size, 26);
  assert.throws(() => selectRules("missing"));

  const changed = new Set([5]);
  const batch = questions(path, text, changed, all);
  assert.equal(batch.length, 25);
  assert.ok(batch.every((q) => q.line === 5));
  assert.equal(batch.filter((q) => q.scope === "2:7-8:1").length, 4);
  const transform = questions(path, text, new Set([7]), all);
  assert.ok(
    transform.some(
      (q) => q.scope === "2:7-8:1" && q.rule.endsWith("/mysterious-name"),
    ),
  );
  const expanded = questions(path, text, new Set([5, 7]), all);
  assert.ok(expanded.every((q) => !batch.some((old) => old.id === q.id)));
  assert.deepEqual(questions(path, text, new Set(), all), []);
  assert.throws(() => questions(path, "const =", "all", all));

  const spans = {};

  const nested = questions(
    path,
    [
      "const load = () => {",
      "  const xs = items.map(x => {",
      "    // Double the item",
      "    return x * 2;",
      "  });",
      "  return xs;",
      "};",
    ].join("\n"),
    "all",
    all,
    spans,
  );

  assert.deepEqual(spans["1:7-7:1"], [[2, 5, 28, 3]]);

  const scopes = (suffix) =>
    nested.filter((q) => q.rule.endsWith(suffix)).map((q) => q.scope);

  assert.deepEqual(scopes("/comments"), ["2:24-5:3"]);
  assert.deepEqual(scopes("/mysterious-name"), ["1:7-7:1"]);

  const tests = questions("apps/cli/e2e/build.test.ts", text, "all", all);
  assert.deepEqual(
    tests.map((q) => q.rule),
    ["anti-slop-effect-jev/test-cannot-fail"],
  );

  const story = "apps/docs/stories/Card.stories.tsx";
  assert.ok(eligible(story));
  assert.deepEqual(
    questions(story, text, "all", all).map((q) => q.rule),
    tests.map((q) => q.rule),
  );

  const [first, second] = batch;
  const hit = { id: first.id, probability: first.cutoff };
  const below = { id: second.id, probability: second.cutoff - 0.01 };
  const report = review(batch, [hit, below]);
  assert.equal(report.answered, 2);
  assert.equal(report.unanswered.length, batch.length - 2);
  assert.deepEqual(report.findings, [
    { ...first, ...hit, severity: "warning" },
  ]);
  assert.throws(() => review(batch, [hit, hit]));
  assert.throws(() =>
    review(questions(path, text + "\n", changed, all), [hit]),
  );

  for (const probability of [-0.1, 1.1, NaN, "0.8", null])
    assert.throws(() => review(batch, [{ ...hit, probability }]));

  const file = {
    path,
    text,
    blob: "abc",
    digest: "snapshot",
    batch: [first, second],
  };

  const cache = join(dir, "scores.json");
  const approved = manifest([file]);
  const calls = [];

  const usage = {
    input_tokens: 1000,
    output_tokens: 0,
    input_tokens_details: { cached_tokens: 100, cache_write_tokens: 200 },
  };

  const client = {
    key: "example",
    fetch: async (url, options) => {
      calls.push({ url, body: JSON.parse(options.body) });

      return Response.json({
        usage,
        answers: [
          { type: "predicate", name: "q1", probability: 0 },
          { type: "predicate", name: "q0", probability: first.cutoff },
        ],
      });
    },
  };

  assert.ok(!approved.includes("fetchRecord"));
  await assert.rejects(
    automatic([file], { approved: "[]" }, client),
    /JEV:manifest/u,
  );
  await assert.rejects(
    automatic([file], { approved }, { ...client, key: "" }),
    /JEV:key/u,
  );
  assert.equal(calls.length, 0);

  const paid = await automatic([file], { approved, cache }, client);
  assert.equal(calls[0].url, "https://api.openai.com/v1/decisions");
  assert.match(calls[0].body.input, /5\| .*fetchRecord/u);
  assert.equal(calls[0].body.questions.length, 2);
  assert.equal(paid.estimatedUsd, 0.000096);
  assert.equal(paid.incomplete, 0);
  assert.deepEqual(
    paid.reports[0].findings.map((q) => q.id),
    [first.id],
  );
  assert.deepEqual(JSON.parse(readFileSync(cache, "utf8")), {
    snapshot: [first.cutoff, 0],
  });
  const reused = await automatic([file], { approved, cache }, client);
  assert.equal(reused.cached, 1);
  assert.equal(reused.estimatedUsd, 0);
  assert.equal(calls.length, 1);

  const huge = planFile(
    { path: "large.ts", blob: "large", text: "x".repeat(64001) },
    "all",
    all,
  );

  const dense = planFile(
    {
      path: "dense.ts",
      blob: "dense",
      text: Array.from(
        { length: 200 },
        (_, i) => "const f" + i + " = () => 0;",
      ).join("\n"),
    },
    "all",
    all,
  );

  const mixed = [huge, file, dense];
  const result = await automatic(mixed, { approved: manifest(mixed) }, client);
  assert.equal(result.eligible, 3);
  assert.equal(result.incomplete, 2);
  assert.equal(result.deferred, 0);
  assert.deepEqual(
    result.skipped.map((item) => item.path),
    ["large.ts", "dense.ts"],
  );
  assert.equal(result.reports[0].path, path);
  assert.equal(calls.length, 2);
  const only = await automatic([huge], { approved: manifest([huge]) }, {});
  assert.equal(only.incomplete, 1);
  assert.equal(only.batches, 0);

  const changedFile = { ...file, digest: "changed" };

  const partial = await automatic(
    [changedFile],
    { approved: manifest([changedFile]), cache },
    {
      ...client,
      fetch: async () =>
        Response.json({
          answers: [
            { name: "q0", type: "refusal" },
            { name: "q1", type: "predicate", probability: 1.5 },
          ],
        }),
    },
  );

  assert.equal(partial.incomplete, 1);
  assert.equal(partial.reports[0].answered, 0);
  assert.deepEqual(JSON.parse(readFileSync(cache, "utf8")), {});

  const many = Array.from({ length: 61 }, (_, i) => ({
    ...file,
    digest: String(i),
  }));

  const budget = { approved: manifest(many) };
  const limited = await automatic(many, budget, client);
  assert.equal(limited.batches, 6);
  assert.equal(limited.deferred, 1);

  const expensive = await automatic(many, budget, {
    ...client,
    fetch: async () =>
      Response.json({ answers: [], usage: { ...usage, input_tokens: 300000 } }),
  });

  assert.equal(expensive.deferred, 51);

  const unavailable = await automatic(many, budget, {
    ...client,
    fetch: async () => new Response("private error", { status: 429 }),
  });

  assert.equal(unavailable.deferred, 51);
  assert.equal(unavailable.incomplete, 61);
  assert.equal(unavailable.failures.length, 10);
  assert.ok(!JSON.stringify(unavailable).includes("private error"));
};
