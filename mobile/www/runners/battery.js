// Nexus background battery reporter (Capacitor Background Runner).
// The OS wakes this about every 15 minutes, even when Nexus is closed. iOS decides the real
// timing. It reads the battery and reports it with a per-device secret; no sign-in is stored here.

addEventListener("setup", (resolve, reject, args) => {
  try {
    const d = args || {};
    if (d.url && d.anon && d.device_id && d.secret) {
      CapacitorKV.set("cfg", JSON.stringify({ url: d.url, anon: d.anon, device_id: d.device_id, secret: d.secret }));
    }
    resolve();
  } catch (e) {
    reject(e);
  }
});

async function report() {
  const raw = CapacitorKV.get("cfg");
  const cfg = raw && raw.value ? JSON.parse(raw.value) : null;
  if (!cfg) return;
  const status = CapacitorDevice.getBatteryStatus();
  const level = typeof status.batteryLevel === "number" ? Math.round(status.batteryLevel * 100) : -1;
  await fetch(String(cfg.url).replace(/\/$/, "") + "/rest/v1/rpc/nexus_handset_bg_report", {
    method: "POST",
    headers: {
      apikey: cfg.anon,
      Authorization: "Bearer " + cfg.anon,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      p_device_id: cfg.device_id,
      p_secret: cfg.secret,
      p_battery: level,
      p_charging: !!status.isCharging,
    }),
  });
}

addEventListener("battery", async (resolve, reject) => {
  try {
    await report();
    resolve();
  } catch (e) {
    // Always resolve: a rejected runner can make the OS back off further.
    resolve();
  }
});
