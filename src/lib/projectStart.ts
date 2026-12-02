export const START_STEPS = [
  { id: "name", label: "Set a display name" },
  { id: "status", label: "Write a status" },
  { id: "quiet", label: "Choose quiet hours" },
  { id: "reply", label: "Save one reply" },
  { id: "device", label: "Name this device" },
] as const;

export function toggleStep(done: string[], id: string) {
  return done.includes(id) ? done.filter((item) => item !== id) : [...done, id];
}

export function startProgress(done: string[]) {
  const known = START_STEPS.filter((step) => done.includes(step.id)).length;
  return { known, total: START_STEPS.length };
}
