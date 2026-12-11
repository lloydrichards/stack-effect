import { expect, test } from "@effect/vitest";
import { indexSharedStories } from "../.storybook/story-policy";

const isPublished = async (
  path: string,
  tags: Array<string> = [],
  subtype: "story" | "test" = "story",
) => {
  const [indexer] = indexSharedStories([
    {
      test: /\.stories\.tsx$/,
      createIndex: async () => [
        { type: "story", subtype, exportName: "Default", tags },
      ],
    },
  ]);

  if (!indexer) throw new Error("Expected a wrapped Storybook indexer");

  const [entry] = await indexer.createIndex(path, { makeTitle: () => "Demo" });

  return (
    entry?.tags?.findLast(
      (tag) => tag === "manifest" || tag === "!manifest",
    ) === "manifest"
  );
};

test.each(["atoms", "molecules", "organisms"])(
  "publishes regular %s stories",
  async (layer) => {
    await expect(
      isPublished(`./stories/components/${layer}/demo.stories.tsx`),
    ).resolves.toBe(true);
  },
);

test("keeps feature examples opt-in", async () => {
  const path = "./stories/components/recipe-builder/demo.stories.tsx";

  await expect(isPublished(path)).resolves.toBe(false);
  await expect(isPublished(path, ["manifest"])).resolves.toBe(true);
  await expect(
    isPublished("./stories/design/tokens.stories.tsx"),
  ).resolves.toBe(false);
});

test("excludes drafts, opt-outs, and tests from a shared group", async () => {
  const path = "./stories/components/atoms/demo.stories.tsx";

  await expect(isPublished(path, ["draft"])).resolves.toBe(false);
  await expect(isPublished(path, ["!manifest"])).resolves.toBe(false);
  await expect(isPublished(path, ["manifest", "!dev"])).resolves.toBe(false);
  await expect(isPublished(path, ["manifest"], "test")).resolves.toBe(false);
});
