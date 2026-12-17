/* Raster live map for iOS 12. Tiles are images. No WebGL, no optional chaining. */
(function () {
  var z = 15;
  var lat = 47.497;
  var lng = 19.04;
  var live = false;
  var mine = null;
  var friends = [];
  var mode = "blurred";
  var frozen = null;
  var mapEl = document.getElementById("map");
  var statusEl = document.getElementById("status");
  var listEl = document.getElementById("list");
  var authEl = document.getElementById("auth");
  var appEl = document.getElementById("app");

  function text(el, value) {
    if (el) el.textContent = value;
  }
  function tileXY(la, ln, zoom) {
    var n = Math.pow(2, zoom);
    var x = ((ln + 180) / 360) * n;
    var s = Math.sin((la * Math.PI) / 180);
    var y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n;
    return { x: x, y: y };
  }
  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function draw() {
    if (!mapEl) return;
    var w = mapEl.clientWidth || 320;
    var h = mapEl.clientHeight || 480;
    var center = tileXY(lat, lng, z);
    var scale = 256;
    var left = center.x * scale - w / 2;
    var top = center.y * scale - h / 2;
    var x0 = Math.floor(left / scale);
    var y0 = Math.floor(top / scale);
    var x1 = Math.floor((left + w) / scale);
    var y1 = Math.floor((top + h) / scale);
    var html = "";
    var max = Math.pow(2, z);
    var x;
    var y;
    for (x = x0; x <= x1; x++) {
      for (y = y0; y <= y1; y++) {
        if (y < 0 || y >= max) continue;
        var wrapped = ((x % max) + max) % max;
        var px = Math.round(x * scale - left);
        var py = Math.round(y * scale - top);
        html +=
          '<img alt="" src="https://tile.openstreetmap.org/' +
          z +
          "/" +
          wrapped +
          "/" +
          y +
          '.png" style="position:absolute;width:256px;height:256px;left:' +
          px +
          "px;top:" +
          py +
          'px">';
      }
    }
    html += pin(lat, lng, left, top, scale, "#00e5ff", "You");
    var i;
    for (i = 0; i < friends.length; i++) {
      var f = friends[i];
      html += pin(f.lat, f.lng, left, top, scale, "#ff2bd6", f.name || "Friend");
    }
    mapEl.innerHTML = html;
  }
  function pin(la, ln, left, top, scale, color, label) {
    var p = tileXY(la, ln, z);
    var px = Math.round(p.x * scale - left);
    var py = Math.round(p.y * scale - top);
    return (
      '<div style="position:absolute;left:' +
      (px - 16) +
      "px;top:" +
      (py - 16) +
      'px;width:32px;text-align:center">' +
      '<div style="width:28px;height:28px;margin:0 auto;border-radius:999px;background:' +
      color +
      ';border:3px solid #fff"></div>' +
      '<div style="margin-top:2px;display:inline-block;max-width:110px;overflow:hidden;white-space:nowrap;background:#07140e;color:#fff;font:700 10px -apple-system,sans-serif;padding:2px 6px;border-radius:999px">' +
      escapeHtml(label) +
      "</div></div>"
    );
  }
  function showAuth(message) {
    if (authEl) authEl.style.display = "block";
    if (appEl) appEl.style.display = "none";
    text(document.getElementById("auth-error"), message || "");
  }
  function showApp() {
    if (authEl) authEl.style.display = "none";
    if (appEl) appEl.style.display = "block";
    draw();
    locate(false);
  }
  function locate(publish) {
    function use(pos) {
      if (!pos) {
        text(statusEl, "Location is off. Allow it to go Live.");
        draw();
        return;
      }
      if (mode === "frozen" && frozen) {
        lat = frozen.lat;
        lng = frozen.lng;
      } else {
        lat = pos.lat;
        lng = pos.lng;
        mine = pos;
      }
      draw();
      if (publish && mode !== "ghost") publishPin(pos);
      else if (!live) text(statusEl, "Map ready. Go Live to share with friends.");
    }
    if (globalLoc()) {
      use(globalLoc());
      return;
    }
    if (!navigator.geolocation) {
      use(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      function (p) {
        use({
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          acc: p.coords.accuracy,
          hdg: p.coords.heading,
          spd: p.coords.speed
        });
      },
      function () {
        use(null);
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
    );
  }
  function globalLoc() {
    var loc = window.__wumpLoc;
    if (!loc || typeof loc.lat !== "number" || typeof loc.lng !== "number") return null;
    return loc;
  }
  window.__wumpLocUpdate = function () {
    if (mode === "frozen") return;
    var loc = globalLoc();
    if (!loc) return;
    lat = loc.lat;
    lng = loc.lng;
    mine = loc;
    draw();
    if (live && mode !== "ghost") publishPin(loc);
  };
  function precision() {
    if (mode === "precise") return "exact";
    if (mode === "blurred") return "city";
    return "approx";
  }
  function publishPin(pos) {
    var point = mode === "frozen" && frozen ? frozen : pos;
    NX.rpc(
      "bump_publish",
      {
        p_lat: point.lat,
        p_lng: point.lng,
        p_accuracy: point.acc || 50,
        p_visible: "friends",
        p_label: null,
        p_precision: precision(),
        p_heading: point.hdg || null,
        p_speed: mode === "frozen" ? 0 : point.spd || null,
        p_battery: null,
        p_place_name: null,
        p_place_locality: null
      },
      function (status, data) {
        if (status >= 200 && status < 300) {
          live = true;
          text(statusEl, mode === "frozen" ? "Frozen pin is live." : "You are Live. Friends can see this pin.");
          loadNearby();
        } else {
          text(statusEl, (data && data.message) || "Couldn't share location.");
        }
      }
    );
  }
  function loadNearby() {
    NX.rpc("bump_nearby", { p_radius_m: 2000 }, function (status, data) {
      friends = [];
      if (status >= 200 && status < 300 && data && data.length) {
        var i;
        for (i = 0; i < data.length; i++) {
          var row = data[i];
          var meters = Math.round(row.meters || 0);
          friends.push({
            lat: row.lat,
            lng: row.lng,
            name: meters < 1000 ? meters + " m" : (meters / 1000).toFixed(1) + " km"
          });
        }
      }
      renderList();
      draw();
    });
  }
  function renderList() {
    if (!listEl) return;
    if (!friends.length) {
      listEl.innerHTML = '<p class="muted">No friends in range. Go Live first — nearby search uses your pin.</p>';
      return;
    }
    var html = "";
    var i;
    for (i = 0; i < friends.length; i++) {
      html += "<li>" + escapeHtml(friends[i].name) + " away</li>";
    }
    listEl.innerHTML = "<ul>" + html + "</ul>";
  }
  function setMode(next) {
    mode = next;
    var buttons = document.querySelectorAll("[data-mode]");
    var i;
    for (i = 0; i < buttons.length; i++) {
      buttons[i].className = buttons[i].getAttribute("data-mode") === next ? "on" : "";
    }
    if (next === "frozen" && mine) frozen = { lat: mine.lat, lng: mine.lng, acc: mine.acc || 40 };
    if (next !== "frozen") frozen = null;
    if (next === "ghost") {
      live = false;
      NX.rpc("wump_set_ghost", { p_on: true }, function (status) {
        if (status === 404 || status === 400 || status >= 500) {
          NX.rpc("bump_clear", {}, function () {
            text(statusEl, "Ghost mode stopped sharing. A newer privacy update lets friends stay on your map.");
          });
        } else {
          text(statusEl, "Ghost mode. Friends cannot see your pin.");
        }
      });
      return;
    }
    NX.rpc("wump_set_ghost", { p_on: false }, function () {});
    text(statusEl, next === "precise" ? "Precise pin." : next === "blurred" ? "Blurred to about 1 km." : "Frozen at this spot.");
    if (live && mine) publishPin(mine);
  }

  var form = document.getElementById("login");
  if (form) {
    form.onsubmit = function (event) {
      event.preventDefault();
      var email = document.getElementById("email").value;
      var password = document.getElementById("password").value;
      text(document.getElementById("auth-error"), "Signing in…");
      NX.login(email, password, function (err) {
        if (err) showAuth(err);
        else showApp();
      });
    };
  }
  var out = document.getElementById("signout");
  if (out) {
    out.onclick = function () {
      NX.logout();
      live = false;
      showAuth("");
    };
  }
  var liveBtn = document.getElementById("live");
  if (liveBtn) {
    liveBtn.onclick = function () {
      if (mode === "ghost") setMode("blurred");
      locate(true);
    };
  }
  var zoomIn = document.getElementById("zin");
  var zoomOut = document.getElementById("zout");
  if (zoomIn) zoomIn.onclick = function () { z = Math.min(18, z + 1); draw(); };
  if (zoomOut) zoomOut.onclick = function () { z = Math.max(3, z - 1); draw(); };
  var modes = document.querySelectorAll("[data-mode]");
  var m;
  for (m = 0; m < modes.length; m++) {
    modes[m].onclick = function () {
      setMode(this.getAttribute("data-mode"));
    };
  }
  var drag = null;
  if (mapEl) {
    mapEl.ontouchstart = function (event) {
      if (!event.touches || !event.touches[0]) return;
      drag = { x: event.touches[0].clientX, y: event.touches[0].clientY, lat: lat, lng: lng };
    };
    mapEl.ontouchmove = function (event) {
      if (!drag || !event.touches || !event.touches[0]) return;
      event.preventDefault();
      var dx = event.touches[0].clientX - drag.x;
      var dy = event.touches[0].clientY - drag.y;
      var scale = (360 / Math.pow(2, z)) / 256;
      lng = drag.lng - dx * scale;
      lat = Math.max(-85, Math.min(85, drag.lat + dy * scale));
      draw();
    };
    mapEl.ontouchend = function () { drag = null; };
  }
  if (!NX.ready()) showAuth("This server is not configured for sign-in.");
  else if (NX.userId()) showApp();
  else showAuth("");
  window.setInterval(function () {
    if (live && mode !== "ghost") locate(true);
    else if (NX.userId()) draw();
  }, 20000);
})();
