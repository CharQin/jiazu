declare module "relationship.js" {
  interface RelationshipFn {
    (options: {
      text: string;
      target?: string;
      sex?: number;
      type?: string;
      reverse?: boolean;
      mode?: string;
      optimal?: boolean;
    }): string[];
    setMode(mode: string, data: Record<string, string[]>): void;
  }
  const relationship: RelationshipFn;
  export default relationship;
}
