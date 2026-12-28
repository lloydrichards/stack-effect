import { NodeServices } from "@effect/platform-node";
import { assert, it } from "@effect/vitest";
import { readMarkdownIndexSeed } from "@repo/catalog/Protocol";
import {
  CatalogDocument,
  Contribution,
  TargetIdentity,
} from "@repo/domain/Catalog";
import { Effect, Predicate, Schema } from "effect";
import { exportOfficialCatalog } from "../src/service";

it.effect(
  "should round-trip the published document with named and self references",
  () =>
    Effect.gen(function* () {
      const json = yield* exportOfficialCatalog.pipe(
        Effect.provide(NodeServices.layer),
      );

      const codec = Schema.fromJsonString(CatalogDocument);
      const document = yield* Schema.decodeEffect(codec)(json);
      assert.strictEqual(
        yield* Schema.encodeEffect(codec)(document),
        json.trim(),
      );

      const index = document.targets
        .flatMap(({ contributions }) => contributions)
        .find(Contribution.guards["markdown-index"]);

      assert.isDefined(index);
      assert.match(index.contents, /\n<!-- stack-effect:guide -->\n$/u);
      const seed = readMarkdownIndexSeed(index.contents);

      assert.isDefined(seed);
      assert.strictEqual(seed.heading, "Guides");
      assert.notInclude(seed.contents, "<!-- stack-effect:");

      const references = document.modules.flatMap((module) => [
        ...module.dependencies.map((dependency) =>
          Predicate.isTagged(dependency, "required-target")
            ? dependency.identity
            : dependency.target,
        ),
        ...module.supportedOn.flatMap((rule) =>
          Predicate.isTagged(rule, "identity") ? [rule.identity] : [],
        ),
      ]);

      assert.include(references, "self");
      const identities = references.filter((reference) => reference !== "self");
      assert.isNotEmpty(identities);

      for (const identity of identities)
        assert.instanceOf(identity, TargetIdentity);
    }),
);
