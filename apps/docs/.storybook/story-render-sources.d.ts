declare module "*.stories.tsx?story-renders" {
  export function renderSource(name: string): string;
}

declare module "*.stories.tsx?story-jsx" {
  export function jsxSource(name: string): string;
}
