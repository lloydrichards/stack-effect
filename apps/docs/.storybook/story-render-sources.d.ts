declare module "*.stories.tsx?story-renders" {
  const renders: Readonly<Record<string, string>>;
  export default renders;
}

declare module "*.stories.tsx?story-jsx" {
  const renders: Readonly<Record<string, string>>;
  export default renders;
}
