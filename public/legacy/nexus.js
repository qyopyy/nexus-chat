/* Plain Nexus chat for iOS 12. Text only. Encrypted messages stay unreadable here. */
(function () {
  var me = null;
  var friends = [];
  var thread = null;

  function text(id, value) {
    var el = document.getElementById(id);
    if (el) el.textContent = value;
  }
  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function showAuth(message) {
    document.getElementById("auth").style.display = "block";
    document.getElementById("app").style.display = "none";
    text("auth-error", message || "");
  }
  function showApp() {
    document.getElementById("auth").style.display = "none";
    document.getElementById("app").style.display = "block";
    me = NX.userId();
    loadFriends();
  }
  function nameOf(row) {
    return row.display_name || row.username || "Friend";
  }
  function loadFriends() {
    NX.rest("GET", "friendships?select=requester_id,addressee_id,status", null, function (status, data) {
      var ids = [];
      if (status >= 200 && status < 300 && data && data.length) {
        var i;
        for (i = 0; i < data.length; i++) {
          var row = data[i];
          if (row.status !== "accepted") continue;
          var other = row.requester_id === me ? row.addressee_id : row.requester_id;
          if (other) ids.push(other);
        }
      }
      if (!ids.length) {
        friends = [];
        renderFriends();
        return;
      }
      var filter = "id=in.(" + ids.join(",") + ")";
      NX.rest("GET", "profiles?select=id,username,display_name&" + filter, null, function (pStatus, profiles) {
        friends = pStatus >= 200 && pStatus < 300 && profiles ? profiles : ids.map(function (id) { return { id: id }; });
        renderFriends();
      });
    });
  }
  function renderFriends() {
    var list = document.getElementById("friends");
    if (!friends.length) {
      list.innerHTML = '<p class="muted">No accepted friends yet. Add them in Nexus on a newer phone, then they show up here.</p>';
      return;
    }
    var html = "";
    var i;
    for (i = 0; i < friends.length; i++) {
      html +=
        '<button type="button" data-id="' +
        escapeHtml(friends[i].id) +
        '">' +
        escapeHtml(nameOf(friends[i])) +
        "</button>";
    }
    list.innerHTML = html;
    var buttons = list.getElementsByTagName("button");
    for (i = 0; i < buttons.length; i++) {
      buttons[i].onclick = function () {
        openThread(this.getAttribute("data-id"), this.textContent);
      };
    }
  }
  function openThread(id, label) {
    thread = { id: id, name: label };
    document.getElementById("thread").style.display = "block";
    text("thread-title", label);
    document.getElementById("messages").innerHTML = '<p class="muted">Opening chat…</p>';
    NX.rpc("get_or_create_dm", { p_user: id }, function (status, data) {
      var conv = typeof data === "string" ? data : data && (data.id || data.get_or_create_dm);
      if (!conv || status >= 400) {
        document.getElementById("messages").innerHTML = '<p class="muted">Couldn\'t open this chat.</p>';
        return;
      }
      thread.conv = conv;
      loadMessages();
    });
  }
  function loadMessages() {
    if (!thread || !thread.conv) return;
    NX.rest(
      "GET",
      "messages?select=id,author_id,content,created_at&conversation_id=eq." +
        encodeURIComponent(thread.conv) +
        "&order=created_at.asc&limit=40",
      null,
      function (status, data) {
        var box = document.getElementById("messages");
        if (!(status >= 200 && status < 300) || !data) {
          box.innerHTML = '<p class="muted">Couldn\'t load messages.</p>';
          return;
        }
        if (!data.length) {
          box.innerHTML = '<p class="muted">No messages yet.</p>';
          return;
        }
        var html = "";
        var i;
        for (i = 0; i < data.length; i++) {
          var row = data[i];
          var body = row.content || "";
          if (body.indexOf("nx1:") === 0) body = "Encrypted message — open Nexus on a newer iPhone to read it.";
          var mine = row.author_id === me;
          html += '<p class="' + (mine ? "me" : "them") + '">' + escapeHtml(body) + "</p>";
        }
        box.innerHTML = html;
        box.scrollTop = box.scrollHeight;
      }
    );
  }
  function send() {
    var input = document.getElementById("composer");
    var body = input.value.replace(/^\s+|\s+$/g, "");
    if (!body || !thread || !thread.conv || !me) return;
    input.value = "";
    NX.rest(
      "POST",
      "messages",
      { conversation_id: thread.conv, author_id: me, content: body },
      function (status) {
        if (status >= 200 && status < 300) loadMessages();
        else text("send-error", "Couldn't send. Voice, photos, and encrypted chats stay on newer iPhones.");
      }
    );
  }

  document.getElementById("login").onsubmit = function (event) {
    event.preventDefault();
    text("auth-error", "Signing in…");
    NX.login(document.getElementById("email").value, document.getElementById("password").value, function (err) {
      if (err) showAuth(err);
      else showApp();
    });
  };
  document.getElementById("signout").onclick = function () {
    NX.logout();
    showAuth("");
  };
  document.getElementById("close-thread").onclick = function () {
    document.getElementById("thread").style.display = "none";
    thread = null;
  };
  document.getElementById("send").onclick = send;
  document.getElementById("composer").onkeydown = function (event) {
    if (event.keyCode === 13) send();
  };
  if (!NX.ready()) showAuth("This server is not configured for sign-in.");
  else if (NX.userId()) showApp();
  else showAuth("");
})();
