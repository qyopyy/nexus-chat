/** A headset selection is an input choice; callers may relax recording quality, but keep the source. */
export function savedMicId(): string {
  try {
    const id = JSON.parse(localStorage.getItem("nexus.voice") || "{}").inputDeviceId;
    return typeof id === "string" && id ? id : "default";
  } catch { return "default"; }
}

export function micFailure(error: unknown) {
  const name = (error as { name?: string } | null)?.name;
  if (name === "NotAllowedError" || name === "SecurityError") return "Allow Nexus to use the microphone in device or browser settings.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "Microphone unavailable. Reconnect your headset or choose another input in Voice settings.";
  return "Couldn’t open the microphone. Check the connection and try again.";
}

export async function openMicrophone(quality: MediaTrackConstraints, id = savedMicId(), devices = navigator.mediaDevices) {
  const source: MediaTrackConstraints = id && id !== "default" ? { deviceId: { exact: id } } : {};
  const request = (audio: MediaTrackConstraints | true) => devices.getUserMedia({ audio });
  let stream: MediaStream;
  try {
    stream = await request({ ...quality, ...source });
  } catch (error) {
    const e = error as DOMException & { constraint?: string };
    if (e?.name !== "OverconstrainedError" || e.constraint === "deviceId" || !Object.keys(quality).length) throw error;
    stream = await request(source.deviceId ? source : true);
  }
  const track = stream.getAudioTracks()[0];
  const actual = track?.getSettings?.().deviceId;
  // Some webviews ignore exact deviceId. The "communications" alias may resolve to a physical ID.
  if (!track || (source.deviceId && id !== "communications" && actual && actual !== id)) {
    stream.getTracks().forEach(t => t.stop());
    throw new DOMException("The selected microphone is unavailable.", "NotFoundError");
  }
  return stream;
}
