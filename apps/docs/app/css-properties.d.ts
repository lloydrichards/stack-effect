import "react";

// Inline styles only pass runtime values as CSS custom properties, which
// classes read with `(--name)`; React's CSSProperties omits those keys.
declare module "react" {
  interface CSSProperties {
    [property: `--${string}`]: string | number | undefined;
  }
}
