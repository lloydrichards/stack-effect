import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// The type scale tokens in app.css are font sizes; without this, twMerge reads
// `text-h1` as a color and drops it next to `text-muted-foreground`.
const twMerge = extendTailwindMerge({
  extend: { theme: { text: ["h1", "h2", "h3", "h4", "h5", "h6", "body"] } },
});

export const cn = (...inputs: Array<ClassValue>) => {
  return twMerge(clsx(inputs));
};
