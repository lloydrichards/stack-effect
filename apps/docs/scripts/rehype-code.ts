import {
  transformerNotationDiff,
  transformerNotationFocus,
  transformerNotationHighlight,
} from "@shikijs/transformers";
// oxlint-disable-next-line import/no-named-as-default -- The cleanup batch uses the named plugin export.
import rehypePrettyCode, { type Options } from "rehype-pretty-code";

const lineHighlights = new Map([
  ["success", "border-l-success bg-success/20 text-success!"],
  ["warning", "border-l-warning bg-warning/20 text-warning!"],
  ["destructive", "border-l-destructive bg-destructive/20 text-destructive!"],
  ["info", "border-l-info bg-info/20 text-info!"],
]);

const charHighlights = new Map([
  ["success", "border-b-success bg-success/20 text-success!"],
  ["warning", "border-b-warning bg-warning/20 text-warning!"],
  ["destructive", "border-b-destructive bg-destructive/20 text-destructive!"],
  ["info", "border-b-info bg-info/20 text-info!"],
]);

export const rehypeCode = [
  rehypePrettyCode,
  {
    theme: { dark: "github-dark", light: "github-light-high-contrast" },
    keepBackground: false,
    transformers: [
      transformerNotationDiff({
        classActiveCode: "[&>[data-line]]:pl-5",
        classLineAdd:
          "diff add relative bg-success/10 before:absolute before:left-1 before:text-success before:content-['+']",
        classLineRemove:
          "diff remove relative bg-destructive/10 before:absolute before:left-1 before:text-destructive before:content-['-']",
      }),
      transformerNotationHighlight({
        classActiveLine:
          "highlighted not-data-[highlighted-line]:border-l-primary not-data-[highlighted-line]:bg-accent/20",
      }),
      transformerNotationFocus({
        classActivePre: [
          "has-focused",
          "[&_[data-line]:not(.focused)]:opacity-40",
          "[&_[data-line]:not(.focused)]:transition-opacity",
          "[&_[data-line]:not(.focused)]:duration-150",
          "hover:[&_[data-line]:not(.focused)]:opacity-100",
        ].join(" "),
      }),
    ],
    onVisitLine(line) {
      line.properties.className = [
        ...(line.properties.className ?? []),
        "border-l-2 px-2 py-0.5 not-[.highlighted]:not-data-[highlighted-line]:border-l-transparent",
      ];
    },
    onVisitHighlightedLine(line, id) {
      line.properties.className?.push(
        lineHighlights.get(id ?? "") ?? "border-l-primary bg-accent/20",
      );
    },
    onVisitHighlightedChars(chars, id) {
      chars.properties.className = id
        ? [
            "border-b px-1 py-0.5 shadow-none [&_span]:text-inherit!",
            charHighlights.get(id) ?? "bg-accent/20",
            ...(charHighlights.has(id) ? ["font-bold"] : []),
          ]
        : ["bg-accent/20"];
    },
    onVisitTitle(title) {
      title.properties.className = [
        "border border-b-0 border-code-block-border bg-code-block px-3 py-2 text-sm font-semibold text-code-block-foreground",
      ];
    },
  },
] satisfies [typeof rehypePrettyCode, Options];
