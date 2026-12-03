declare module "*.stories.tsx?story-renders" {
  const renders: Readonly<Record<string, string>>;
  export default renders;
}
