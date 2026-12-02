export type LocalProject = { device: string; steps: string[]; accent: string };

export function projectExport(data: LocalProject) {
  return JSON.stringify({ app: "nexus-project", version: "1.19.0", ...data }, null, 2);
}
