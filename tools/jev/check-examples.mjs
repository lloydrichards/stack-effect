import assert from "node:assert/strict";
import { eligible, questions, review, selectRules } from "./review.mjs";

export const checkAdvisory = () => {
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
  );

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
};
