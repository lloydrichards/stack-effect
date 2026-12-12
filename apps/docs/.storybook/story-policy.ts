import { combineTags } from "storybook/internal/csf";
import type { Indexer } from "storybook/internal/types";

const sharedStory =
  /(?:^|[\\/])stories[\\/]components[\\/](atoms|molecules|organisms)[\\/]/;

export const indexSharedStories = (
  indexers: Array<Indexer> = [],
): Array<Indexer> =>
  indexers.map((indexer) => ({
    ...indexer,
    async createIndex(fileName, options) {
      const entries = await indexer.createIndex(fileName, options);

      return entries.map((entry) => {
        const tags = entry.tags ?? [];
        const effective = combineTags("dev", ...tags);

        const visible =
          effective.includes("dev") &&
          !effective.includes("draft") &&
          !(entry.type === "story" && entry.subtype === "test");

        const autoPublish =
          entry.type === "story" &&
          sharedStory.test(fileName) &&
          combineTags("manifest", ...tags).includes("manifest");

        const publish =
          visible && (autoPublish || effective.includes("manifest"));

        return {
          ...entry,
          tags: [...tags, publish ? "manifest" : "!manifest"],
        };
      });
    },
  }));
