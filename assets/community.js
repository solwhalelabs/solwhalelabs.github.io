/* c/SolWhale client. DOM builders only. */
(function () {
  "use strict";

  var API = "https://auth.solwhalelabs.com";
  var TOKEN_KEY = "swl_auth_token";
  var HANDLE_KEY = "swl_community_handle";
  var MEDIA_PREFIX = "https://auth.solwhalelabs.com/v1/community/media/";

  var state = {
    token: null,
    user: null,
    category: "all",
    sort: "latest",
    q: "",
    composeCategory: "ideas",
    posts: [],
    file: null,
    previewUrl: null,
    mediaBlobUrls: [],
    searchTimer: 0
  };

  function revokeFeedMediaBlobs() {
    while (state.mediaBlobUrls.length) {
      var u = state.mediaBlobUrls.pop();
      try { URL.revokeObjectURL(u); } catch (_) {}
    }
  }

  function attachAuthedMedia(el, mediaUrl) {
    if (!state.token || !safeMediaUrl(mediaUrl)) return;
    fetch(mediaUrl, { headers: { Authorization: "Bearer " + state.token } })
      .then(function (res) { return res.ok ? res.blob() : null; })
      .then(function (blob) {
        if (!blob) return;
        var objUrl = URL.createObjectURL(blob);
        state.mediaBlobUrls.push(objUrl);
        el.src = objUrl;
      })
      .catch(function () {});
  }

  var gate = document.getElementById("cm-gate");
  var app = document.getElementById("cm-app");
  var feed = document.getElementById("cm-feed");
  var searchForm = document.getElementById("cm-search-form");
  var searchInput = document.getElementById("cm-search");
  var headerSignin = document.getElementById("cm-header-signin");
  var composer = document.getElementById("cm-composer");
  var titleInput = document.getElementById("cm-title");
  var bodyInput = document.getElementById("cm-body");
  var handleInput = document.getElementById("cm-handle");
  var counter = document.getElementById("cm-counter");
  var fileInput = document.getElementById("cm-file");
  var preview = document.getElementById("cm-preview");
  var removeMedia = document.getElementById("cm-media-remove");
  var uploadStatus = document.getElementById("cm-upload-status");
  var postStatus = document.getElementById("cm-status");
  var postBtn = document.getElementById("cm-post-btn");
  var toast = document.getElementById("cm-toast");

  function storedToken() {
    try {
      return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || null;
    } catch (_) { return null; }
  }
  function saveToken(tok) {
    state.token = tok || null;
    try {
      if (tok) localStorage.setItem(TOKEN_KEY, tok);
      else {
        localStorage.removeItem(TOKEN_KEY);
        sessionStorage.removeItem(TOKEN_KEY);
      }
    } catch (_) {}
  }
  function setStatus(el, msg, kind) {
    if (!el) return;
    el.textContent = msg || "";
    el.classList.remove("is-err", "is-ok");
    if (kind) el.classList.add(kind === "err" ? "is-err" : "is-ok");
  }
  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(showToast.t);
    showToast.t = setTimeout(function () { toast.hidden = true; }, 1800);
  }
  function api(path, opts) {
    opts = opts || {};
    var headers = { Accept: "application/json" };
    if (state.token) headers.Authorization = "Bearer " + state.token;
    var body;
    if (opts.file) {
      headers["Content-Type"] = opts.file.type || "application/octet-stream";
      body = opts.file;
    } else if (opts.body) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(opts.body);
    }
    return fetch(API + path, { method: opts.method || "GET", headers: headers, body: body }).then(function (res) {
      return res.json().catch(function () { return { ok: false, error: "Request failed." }; }).then(function (data) {
        return { status: res.status, ok: res.ok && data && data.ok !== false, data: data };
      });
    });
  }
  function relTime(iso) {
    var ms = Date.parse(iso);
    if (!isFinite(ms)) return "";
    var diff = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (diff < 45) return "just now";
    if (diff < 3600) return Math.floor(diff / 60) + "m ago";
    if (diff < 86400) return Math.floor(diff / 3600) + "h ago";
    if (diff < 86400 * 30) return Math.floor(diff / 86400) + "d ago";
    try { return new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short" }); }
    catch (_) { return String(iso).slice(0, 10); }
  }
  function initials(handle, team) {
    if (team) return "SW";
    var clean = String(handle || "M").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
    return clean.slice(0, 2) || "M";
  }
  function splitPost(body) {
    var text = String(body || "");
    var idx = text.indexOf("\n\n");
    if (idx > 0 && idx <= 140) {
      return { title: text.slice(0, idx).trim(), body: text.slice(idx + 2).trim() };
    }
    var nl = text.indexOf("\n");
    if (nl > 0 && nl <= 120) {
      return { title: text.slice(0, nl).trim(), body: text.slice(nl + 1).trim() };
    }
    return { title: text, body: "" };
  }
  function signedIn() { return !!(state.token && state.user); }

  function syncShell() {
    var on = signedIn();
    if (gate) gate.hidden = on;
    if (app) app.hidden = !on;
    if (searchForm) searchForm.hidden = !on;
    if (headerSignin) {
      if (on) {
        var label = "Account";
        if (state.user && state.user.community_handle) label = "u/" + String(state.user.community_handle).replace(/^@+/, "");
        else if (state.user && state.user.x_username) label = "u/" + String(state.user.x_username).replace(/^@+/, "");
        headerSignin.textContent = label;
        headerSignin.setAttribute("href", "/account/");
      } else {
        headerSignin.textContent = "Sign in";
        headerSignin.setAttribute("href", "/account/?next=/community/");
      }
    }
  }

  function checkSession() {
    var tok = storedToken();
    if (!tok) {
      state.token = null;
      state.user = null;
      syncShell();
      return Promise.resolve();
    }
    state.token = tok;
    return api("/auth/me").then(function (r) {
      if (r.ok && r.data && r.data.user) {
        state.user = r.data.user;
        if (state.user.community_handle && handleInput) {
          handleInput.value = state.user.community_handle;
          try { localStorage.setItem(HANDLE_KEY, state.user.community_handle); } catch (_) {}
        }
      } else {
        saveToken(null);
        state.user = null;
      }
      syncShell();
    }).catch(function () {
      state.user = null;
      syncShell();
    });
  }

  function metaRow(handle, team, when, category) {
    var meta = document.createElement("div");
    meta.className = "cm-meta";
    var av = document.createElement("span");
    av.className = "cm-mini" + (team ? " is-team" : "");
    av.textContent = initials(handle, team);
    av.setAttribute("aria-hidden", "true");
    meta.appendChild(av);
    var user = document.createElement("span");
    user.className = "cm-user";
    user.textContent = "u/" + handle;
    meta.appendChild(user);
    if (team) {
      var mod = document.createElement("span");
      mod.className = "cm-mod";
      mod.textContent = "MOD";
      meta.appendChild(mod);
      var badge = document.createElement("span");
      badge.className = "cm-mod";
      badge.textContent = "SolWhale Labs";
      meta.appendChild(badge);
    }
    var time = document.createElement("span");
    time.textContent = "· " + relTime(when);
    meta.appendChild(time);
    if (category) {
      var flair = document.createElement("span");
      flair.className = "cm-flair cat-" + category;
      flair.textContent = category;
      meta.appendChild(flair);
    }
    return meta;
  }

  function safeMediaUrl(url) {
    return typeof url === "string" && url.indexOf(MEDIA_PREFIX) === 0;
  }

  function buildReply(reply) {
    var item = document.createElement("div");
    item.className = "cm-reply";
    item.appendChild(metaRow(reply.author_handle, reply.is_team, reply.created_at, null));
    var body = document.createElement("p");
    body.className = "cm-reply-body";
    body.textContent = reply.body;
    item.appendChild(body);
    return item;
  }

  function loadReplies(postId, list, note) {
    list.textContent = "";
    note.textContent = "Loading comments...";
    api("/v1/community/posts/" + encodeURIComponent(postId) + "/replies").then(function (r) {
      list.textContent = "";
      if (!r.ok) {
        note.textContent = (r.data && r.data.error) || "Could not load comments.";
        return;
      }
      var replies = (r.data && r.data.replies) || [];
      note.textContent = replies.length ? "" : "No comments yet.";
      replies.forEach(function (rep) { list.appendChild(buildReply(rep)); });
    }).catch(function () { note.textContent = "Could not load comments."; });
  }

  function buildPost(post) {
    var card = document.createElement("article");
    card.className = "cm-post";
    card.id = "post-" + post.id;

    card.appendChild(metaRow(post.author_handle, post.is_team, post.created_at, post.category));

    var parts = splitPost(post.body);
    var title = document.createElement("h2");
    title.className = "cm-post-title";
    title.textContent = parts.title;
    card.appendChild(title);
    if (parts.body) {
      var body = document.createElement("p");
      body.className = "cm-post-body";
      body.textContent = parts.body;
      card.appendChild(body);
    }

    if (safeMediaUrl(post.media_url) && (post.media_type === "image" || post.media_type === "video")) {
      var media = document.createElement("div");
      media.className = "cm-media";
      if (post.media_type === "video") {
        var video = document.createElement("video");
        video.controls = true;
        video.playsInline = true;
        video.preload = "metadata";
        attachAuthedMedia(video, post.media_url);
        media.appendChild(video);
      } else {
        var img = document.createElement("img");
        img.alt = "";
        attachAuthedMedia(img, post.media_url);
        media.appendChild(img);
      }
      card.appendChild(media);
    }

    var actions = document.createElement("div");
    actions.className = "cm-actions";

    var vote = document.createElement("button");
    vote.type = "button";
    vote.className = "cm-pill" + (post.viewer_voted ? " is-voted" : "");
    vote.setAttribute("aria-pressed", post.viewer_voted ? "true" : "false");
    var voteText = document.createElement("span");
    voteText.textContent = "▲ " + String(post.upvotes || 0);
    vote.appendChild(voteText);
    vote.addEventListener("click", function () {
      vote.disabled = true;
      api("/v1/community/posts/" + encodeURIComponent(post.id) + "/vote", { method: "POST" }).then(function (r) {
        vote.disabled = false;
        if (!r.ok) { showToast((r.data && r.data.error) || "Could not upvote."); return; }
        post.upvotes = r.data.upvotes;
        post.viewer_voted = !!r.data.viewer_voted;
        voteText.textContent = "▲ " + String(post.upvotes || 0);
        vote.classList.toggle("is-voted", post.viewer_voted);
        vote.setAttribute("aria-pressed", post.viewer_voted ? "true" : "false");
      }).catch(function () { vote.disabled = false; });
    });
    actions.appendChild(vote);

    var commentsBtn = document.createElement("button");
    commentsBtn.type = "button";
    commentsBtn.className = "cm-pill";
    var commentsLabel = document.createElement("span");
    commentsLabel.textContent = "💬 " + String(post.reply_count || 0) + " Comments";
    commentsBtn.appendChild(commentsLabel);
    actions.appendChild(commentsBtn);

    var share = document.createElement("button");
    share.type = "button";
    share.className = "cm-pill";
    share.textContent = "↗ Share";
    share.addEventListener("click", function () {
      var link = "https://solwhalelabs.com/community/#post-" + post.id;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).then(function () { showToast("Link copied"); }).catch(function () { showToast(link); });
      } else {
        showToast(link);
      }
    });
    actions.appendChild(share);

    var more = document.createElement("button");
    more.type = "button";
    more.className = "cm-pill cm-more";
    more.setAttribute("aria-label", "More actions");
    more.textContent = "•••";
    actions.appendChild(more);

    var menu = document.createElement("div");
    menu.className = "cm-menu";
    menu.hidden = true;
    var report = document.createElement("button");
    report.type = "button";
    report.textContent = "Report";
    report.addEventListener("click", function () {
      api("/v1/community/posts/" + encodeURIComponent(post.id) + "/report", {
        method: "POST",
        body: { reason: "Reported from c/SolWhale" }
      }).then(function (r) {
        menu.hidden = true;
        showToast(r.ok ? "Report received" : ((r.data && r.data.error) || "Could not report"));
      });
    });
    menu.appendChild(report);
    if (post.is_author) {
      var del = document.createElement("button");
      del.type = "button";
      del.textContent = "Delete";
      del.addEventListener("click", function () {
        api("/v1/community/posts/" + encodeURIComponent(post.id), { method: "DELETE" }).then(function (r) {
          if (r.ok) card.remove();
          else showToast((r.data && r.data.error) || "Could not delete");
        });
      });
      menu.appendChild(del);
    }
    more.addEventListener("click", function () { menu.hidden = !menu.hidden; });
    actions.appendChild(menu);
    card.appendChild(actions);

    var thread = document.createElement("div");
    thread.className = "cm-thread";
    thread.hidden = true;
    var list = document.createElement("div");
    list.className = "cm-replies";
    thread.appendChild(list);
    var note = document.createElement("p");
    note.className = "cm-note";
    thread.appendChild(note);

    var form = document.createElement("form");
    form.className = "cm-reply-form";
    var input = document.createElement("input");
    input.type = "text";
    input.maxLength = 400;
    input.placeholder = "Add a comment";
    input.setAttribute("aria-label", "Add a comment");
    var send = document.createElement("button");
    send.type = "submit";
    send.className = "cm-btn cm-btn-primary";
    send.textContent = "Comment";
    form.appendChild(input);
    form.appendChild(send);
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var txt = input.value.trim();
      if (txt.length < 2) { note.textContent = "Comment must be at least 2 characters."; return; }
      send.disabled = true;
      var handleVal = handleInput ? handleInput.value.trim() : "";
      api("/v1/community/posts/" + encodeURIComponent(post.id) + "/replies", {
        method: "POST",
        body: { body: txt, handle: handleVal || undefined }
      }).then(function (r) {
        send.disabled = false;
        if (!r.ok) { note.textContent = (r.data && r.data.error) || "Could not comment."; return; }
        input.value = "";
        note.textContent = "";
        if (r.data && r.data.reply) list.appendChild(buildReply(r.data.reply));
        post.reply_count = r.data.reply_count || ((post.reply_count || 0) + 1);
        commentsLabel.textContent = "💬 " + String(post.reply_count) + " Comments";
      }).catch(function () { send.disabled = false; });
    });
    thread.appendChild(form);

    commentsBtn.addEventListener("click", function () {
      var opening = thread.hidden;
      thread.hidden = !opening;
      if (opening) {
        loadReplies(post.id, list, note);
        input.focus();
      }
    });
    card.appendChild(thread);
    return card;
  }

  function renderFeed() {
    revokeFeedMediaBlobs();
    feed.textContent = "";
    if (!state.posts.length) {
      var empty = document.createElement("div");
      empty.className = "cm-post cm-empty";
      empty.textContent = state.q ? "No posts match that search." : "No posts here yet.";
      feed.appendChild(empty);
      return;
    }
    state.posts.forEach(function (post) { feed.appendChild(buildPost(post)); });
    if (location.hash.indexOf("#post-") === 0) {
      var target = document.getElementById(location.hash.slice(1));
      if (target) target.scrollIntoView({ block: "start" });
    }
  }

  function loadPosts() {
    if (!signedIn() || !feed) return;
    var q = "?category=" + encodeURIComponent(state.category) + "&sort=" + encodeURIComponent(state.sort) + "&limit=30";
    if (state.q) q += "&q=" + encodeURIComponent(state.q);
    api("/v1/community/posts" + q).then(function (r) {
      if (r.status === 401) {
        saveToken(null);
        state.user = null;
        syncShell();
        return;
      }
      if (!r.ok) {
        feed.textContent = "";
        var err = document.createElement("div");
        err.className = "cm-post cm-empty";
        err.textContent = (r.data && r.data.error) || "Could not load posts.";
        feed.appendChild(err);
        return;
      }
      state.posts = (r.data && r.data.posts) || [];
      renderFeed();
    }).catch(function () {
      feed.textContent = "";
      var err = document.createElement("div");
      err.className = "cm-post cm-empty";
      err.textContent = "Could not load posts.";
      feed.appendChild(err);
    });
  }

  function openComposer() {
    if (!composer) return;
    composer.hidden = false;
    if (titleInput) titleInput.focus();
  }

  function clearPreview() {
    if (state.previewUrl) {
      try { URL.revokeObjectURL(state.previewUrl); } catch (_) {}
    }
    state.previewUrl = null;
    state.file = null;
    if (preview) { preview.textContent = ""; preview.hidden = true; }
    if (removeMedia) removeMedia.hidden = true;
    if (fileInput) fileInput.value = "";
    setStatus(uploadStatus, "", "");
  }

  function combinedLength() {
    var title = titleInput ? titleInput.value.trim() : "";
    var body = bodyInput ? bodyInput.value.trim() : "";
    if (title && body) return title.length + 2 + body.length;
    return (title || body).length;
  }
  function updateCounter() {
    if (!counter) return;
    counter.textContent = String(combinedLength()) + " / 600";
  }

  document.querySelectorAll("[data-filter-cat]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.category = btn.getAttribute("data-filter-cat") || "all";
      document.querySelectorAll("[data-filter-cat]").forEach(function (b) {
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
      loadPosts();
    });
  });
  document.querySelectorAll("[data-sort]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.sort = btn.getAttribute("data-sort") || "latest";
      document.querySelectorAll("[data-sort]").forEach(function (b) {
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
      loadPosts();
    });
  });
  document.querySelectorAll("[data-compose-cat]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.composeCategory = btn.getAttribute("data-compose-cat") || "ideas";
      document.querySelectorAll("[data-compose-cat]").forEach(function (b) {
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
    });
  });

  ["cm-create", "cm-create-side"].forEach(function (id) {
    var btn = document.getElementById(id);
    if (btn) btn.addEventListener("click", openComposer);
  });
  var closeBtn = document.getElementById("cm-compose-close");
  if (closeBtn) closeBtn.addEventListener("click", function () { composer.hidden = true; });

  if (titleInput) titleInput.addEventListener("input", updateCounter);
  if (bodyInput) bodyInput.addEventListener("input", updateCounter);

  if (fileInput) {
    fileInput.addEventListener("change", function () {
      var file = fileInput.files && fileInput.files[0];
      if (!file) return;
      var okTypes = {
        "image/jpeg": 10 * 1024 * 1024,
        "image/png": 10 * 1024 * 1024,
        "image/webp": 10 * 1024 * 1024,
        "image/gif": 10 * 1024 * 1024,
        "video/mp4": 25 * 1024 * 1024,
        "video/webm": 25 * 1024 * 1024,
        "video/quicktime": 25 * 1024 * 1024
      };
      if (!okTypes[file.type]) {
        setStatus(uploadStatus, "Use a JPEG, PNG, WebP, GIF, MP4, WebM, or MOV file.", "err");
        fileInput.value = "";
        return;
      }
      if (file.size > okTypes[file.type]) {
        setStatus(uploadStatus, file.type.indexOf("image/") === 0 ? "Images must be 10 MB or smaller." : "Videos must be 25 MB or smaller.", "err");
        fileInput.value = "";
        return;
      }
      if (state.previewUrl) {
        try { URL.revokeObjectURL(state.previewUrl); } catch (_) {}
      }
      state.file = file;
      state.previewUrl = URL.createObjectURL(file);
      preview.textContent = "";
      if (file.type.indexOf("video/") === 0) {
        var v = document.createElement("video");
        v.controls = true;
        v.playsInline = true;
        v.preload = "metadata";
        v.src = state.previewUrl;
        preview.appendChild(v);
      } else {
        var img = document.createElement("img");
        img.src = state.previewUrl;
        img.alt = "";
        preview.appendChild(img);
      }
      preview.hidden = false;
      removeMedia.hidden = false;
      setStatus(uploadStatus, "Ready to upload.", "ok");
    });
  }
  if (removeMedia) removeMedia.addEventListener("click", clearPreview);

  if (postBtn) {
    postBtn.addEventListener("click", function () {
      var title = titleInput ? titleInput.value.trim() : "";
      var body = bodyInput ? bodyInput.value.trim() : "";
      var text = title && body ? title + "\n\n" + body : (title || body);
      if (text.length < 3 || text.length > 600) {
        setStatus(postStatus, "Post must be between 3 and 600 characters.", "err");
        return;
      }
      var handleVal = handleInput ? handleInput.value.trim().replace(/^@+/, "").replace(/^u\//i, "") : "";
      if (handleVal) {
        try { localStorage.setItem(HANDLE_KEY, handleVal); } catch (_) {}
      }
      postBtn.disabled = true;

      var syncProfile = Promise.resolve();
      if (handleVal && (!state.user || state.user.community_handle !== handleVal)) {
        syncProfile = api("/v1/profile", { method: "PATCH", body: { handle: handleVal } }).then(function (pr) {
          if (pr.ok && pr.data && pr.data.user) {
            state.user = pr.data.user;
            syncShell();
          } else if (!pr.ok && pr.data && pr.data.error) {
            throw new Error(pr.data.error);
          }
        });
      }

      var upload = syncProfile.then(function () { return null; });
      if (state.file) {
        setStatus(uploadStatus, "Uploading...", "");
        upload = syncProfile.then(function () {
          return api("/v1/community/media", { method: "POST", file: state.file });
        }).then(function (r) {
          if (!r.ok) throw new Error((r.data && r.data.error) || "Upload failed.");
          setStatus(uploadStatus, "Upload complete.", "ok");
          return r.data;
        });
      }

      upload.then(function (media) {
        var payload = { category: state.composeCategory, body: text, handle: handleVal || undefined };
        if (media && media.media_url) {
          payload.media_url = media.media_url;
          payload.media_type = media.media_type;
        }
        return api("/v1/community/posts", { method: "POST", body: payload });
      }).then(function (r) {
        postBtn.disabled = false;
        if (!r.ok) {
          setStatus(postStatus, (r.data && r.data.error) || "Could not publish post.", "err");
          return;
        }
        if (titleInput) titleInput.value = "";
        if (bodyInput) bodyInput.value = "";
        updateCounter();
        clearPreview();
        setStatus(postStatus, "Posted.", "ok");
        composer.hidden = true;
        if (r.data && r.data.post && (state.category === "all" || state.category === state.composeCategory) && !state.q) {
          state.posts.unshift(r.data.post);
          renderFeed();
        } else {
          loadPosts();
        }
      }).catch(function (err) {
        postBtn.disabled = false;
        setStatus(uploadStatus, err && err.message ? err.message : "Upload failed.", "err");
      });
    });
  }

  if (searchForm) {
    searchForm.addEventListener("submit", function (ev) {
      ev.preventDefault();
      state.q = searchInput ? searchInput.value.trim() : "";
      loadPosts();
    });
  }
  if (searchInput) {
    searchInput.addEventListener("input", function () {
      clearTimeout(state.searchTimer);
      state.searchTimer = setTimeout(function () {
        state.q = searchInput.value.trim();
        loadPosts();
      }, 280);
    });
  }

  var authForm = document.getElementById("cm-auth-form");
  var authEmail = document.getElementById("cm-auth-email");
  var authSend = document.getElementById("cm-auth-send");
  var codeRow = document.getElementById("cm-auth-code-row");
  var authCode = document.getElementById("cm-auth-code");
  var authVerify = document.getElementById("cm-auth-verify");
  var authStatus = document.getElementById("cm-auth-status");

  if (authForm) {
    authForm.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var email = authEmail.value.trim().toLowerCase();
      if (!email || email.indexOf("@") < 0) {
        setStatus(authStatus, "Enter a valid email address.", "err");
        return;
      }
      authSend.disabled = true;
      setStatus(authStatus, "Sending 6-digit code...", "");
      api("/auth/request-code", { method: "POST", body: { email: email } }).then(function (r) {
        authSend.disabled = false;
        if (!r.ok) {
          setStatus(authStatus, (r.data && r.data.error) || "Could not send code.", "err");
          return;
        }
        setStatus(authStatus, "Code sent. Enter the 6 digits.", "ok");
        codeRow.hidden = false;
        authCode.focus();
      }).catch(function () {
        authSend.disabled = false;
        setStatus(authStatus, "Could not send code.", "err");
      });
    });
  }
  if (authVerify) {
    authVerify.addEventListener("click", function () {
      var email = authEmail.value.trim().toLowerCase();
      var code = authCode.value.replace(/\D/g, "");
      if (code.length !== 6) {
        setStatus(authStatus, "Enter the 6-digit code.", "err");
        return;
      }
      authVerify.disabled = true;
      api("/auth/verify-code", { method: "POST", body: { email: email, code: code } }).then(function (r) {
        authVerify.disabled = false;
        if (!r.ok || !r.data || !r.data.token) {
          setStatus(authStatus, (r.data && r.data.error) || "Invalid or expired code.", "err");
          return;
        }
        saveToken(r.data.token);
        state.user = r.data.user || {};
        syncShell();
        loadPosts();
      }).catch(function () {
        authVerify.disabled = false;
        setStatus(authStatus, "Could not sign in.", "err");
      });
    });
  }

  try {
    var saved = localStorage.getItem(HANDLE_KEY);
    if (saved && handleInput) handleInput.value = saved;
  } catch (_) {}

  checkSession().then(function () {
    if (signedIn()) loadPosts();
  });
})();
