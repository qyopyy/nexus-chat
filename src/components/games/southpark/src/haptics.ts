export async function haptic(kind: 'light' | 'medium' | 'heavy' = 'medium') {
  const ms = kind === 'heavy' ? 42 : kind === 'light' ? 12 : 22;
  try {
    const { Haptics, ImpactStyle } = await import('@capacitor/haptics');
    const style = kind === 'heavy' ? ImpactStyle.Heavy : kind === 'light' ? ImpactStyle.Light : ImpactStyle.Medium;
    await Haptics.impact({ style });
  } catch {
    /* Browser and desktop have no Capacitor bridge. */
  }
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(ms);
  }
}
