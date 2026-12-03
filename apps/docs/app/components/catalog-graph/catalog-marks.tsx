import { catalogColor } from "./catalog-colors";

export const CatalogSwatch = ({
  index,
  outlined,
}: {
  index: number;
  outlined: boolean;
}) => (
  <svg viewBox="-10 -10 20 20" aria-hidden="true">
    <circle
      className="canvas-catalog-color text-(--catalog-color)"
      data-outlined={outlined}
      style={{ "--catalog-color": catalogColor(index) }}
      r="5.3"
    />
  </svg>
);
