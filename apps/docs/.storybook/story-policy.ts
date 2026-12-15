import { combineTags } from "storybook/internal/csf";
import {
  type CsfFile,
  enrichCsfMeta,
  extractDescription,
  loadCsf,
} from "storybook/internal/csf-tools";
import type { CsfEnricher, Indexer } from "storybook/internal/types";

// Storybook 11.0.2 records the factory call but skips its declaration when
// reading the JSDoc above preview.meta(). Both Autodocs and the manifest use it.
const factoryStatement = (csf: CsfFile) =>
  csf._metaFactoryCall && csf.editor.statementOf(csf._metaFactoryCall);

export const withFactoryDocs =
  (enrich?: CsfEnricher): CsfEnricher =>
  async (csf, source) => {
    if (!source._metaStatement && source._metaFactoryCall) {
      source._metaStatement = factoryStatement(source);
      enrichCsfMeta(csf, source);
    }

    await enrich?.(csf, source);
  };

export const factoryDescription = (source: string, fileName: string) => {
  const csf = loadCsf(source, {
    fileName,
    makeTitle: (title) => title,
  }).parse();

  return extractDescription(factoryStatement(csf), csf.editor);
};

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
