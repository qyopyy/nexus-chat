/* iOS 12 / Safari 12. No optional chaining, nullish coalescing, or modules. */
(function (global) {
  function session() {
    try {
      return JSON.parse(global.localStorage.getItem("nx.legacy.session") || "null");
    } catch (e) {
      return null;
    }
  }
  function saveSession(value) {
    try {
      if (!value) global.localStorage.removeItem("nx.legacy.session");
      else global.localStorage.setItem("nx.legacy.session", JSON.stringify(value));
    } catch (e) {}
  }
  function userId() {
    var s = session();
    if (!s || !s.access_token) return null;
    var parts = String(s.access_token).split(".");
    if (parts.length < 2) return null;
    try {
      var body = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      while (body.length % 4) body += "=";
      var json = JSON.parse(global.atob(body));
      return json.sub || null;
    } catch (e) {
      return null;
    }
  }
  function xhr(method, path, body, auth, cb) {
    var base = global.NX_URL || "";
    var key = global.NX_KEY || "";
    if (!base || !key) {
      cb(0, { message: "This server has no Supabase URL yet." });
      return;
    }
    var req = new XMLHttpRequest();
    req.open(method, base + path, true);
    req.setRequestHeader("apikey", key);
    req.setRequestHeader("Content-Type", "application/json");
    var s = session();
    if (auth && s && s.access_token) req.setRequestHeader("Authorization", "Bearer " + s.access_token);
    req.onreadystatechange = function () {
      if (req.readyState !== 4) return;
      var data = null;
      try {
        data = JSON.parse(req.responseText || "null");
      } catch (e) {
        data = { message: req.responseText || "Bad response" };
      }
      if (req.status === 401 && auth && s && s.refresh_token && path.indexOf("/auth/v1/token") !== 0) {
        refresh(function (ok) {
          if (!ok) {
            cb(401, data);
            return;
          }
          xhr(method, path, body, auth, cb);
        });
        return;
      }
      cb(req.status, data);
    };
    req.send(body == null ? null : JSON.stringify(body));
  }
  function refresh(cb) {
    var s = session();
    if (!s || !s.refresh_token) {
      cb(false);
      return;
    }
    xhr("POST", "/auth/v1/token?grant_type=refresh_token", { refresh_token: s.refresh_token }, false, function (status, data) {
      if (status >= 200 && status < 300 && data && data.access_token) {
        saveSession(data);
        cb(true);
      } else {
        saveSession(null);
        cb(false);
      }
    });
  }
  global.NX = {
    ready: function () {
      return !!(global.NX_URL && global.NX_KEY);
    },
    session: session,
    userId: userId,
    login: function (email, password, cb) {
      xhr("POST", "/auth/v1/token?grant_type=password", { email: email, password: password }, false, function (status, data) {
        if (status >= 200 && status < 300 && data && data.access_token) {
          saveSession(data);
          cb(null);
        } else {
          cb((data && (data.error_description || data.msg || data.message)) || "Sign-in failed");
        }
      });
    },
    logout: function () {
      saveSession(null);
    },
    rpc: function (name, body, cb) {
      xhr("POST", "/rest/v1/rpc/" + name, body || {}, true, cb);
    },
    rest: function (method, path, body, cb) {
      xhr(method, "/rest/v1/" + path, body, true, cb);
    }
  };
})(window);
