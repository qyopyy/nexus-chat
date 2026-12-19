import presets from "./snapCameraPresets.json";

export function cameraPreset(command: string) {
  const key = command.trim().toLowerCase();
  return presets.find(p => p.command === key);
}
