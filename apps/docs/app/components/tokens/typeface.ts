import { cn } from "~/lib/utils";

/**
 * Type scale based on 1.2 ratio (minor third), from the `--text-h*` and
 * `--text-body` tokens in app.css.
 * Headings use font-heading (JetBrains Mono) with tighter tracking.
 * Body uses font-sans (Inter) with comfortable leading.
 */

export const typefaceHeading1 = (className?: string) =>
  cn("font-heading text-h1 font-bold", className);

export const typefaceHeading2 = (className?: string) =>
  cn("font-heading text-h2 font-bold", className);

export const typefaceHeading3 = (className?: string) =>
  cn("font-heading text-h3 font-semibold", className);

export const typefaceHeading4 = (className?: string) =>
  cn("font-heading text-h4 font-semibold", className);

export const typefaceHeading5 = (className?: string) =>
  cn("font-heading text-h5 font-medium", className);

export const typefaceHeading6 = (className?: string) =>
  cn("font-heading text-h6 font-medium", className);

export const typefaceBody = (className?: string) =>
  cn("font-sans text-body tracking-normal", className);

export const typefaceAnchor = (className?: string) =>
  cn(
    "font-medium underline decoration-primary/40 underline-offset-3 hover:decoration-primary transition-colors duration-150",
    className,
  );
