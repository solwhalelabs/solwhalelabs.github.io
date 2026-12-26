/* SolWhale Community Timeline client — strict textContent/DOM builders, zero innerHTML. */
(function () {
  "use strict";

  var API = "https://auth.solwhalelabs.com";
  var TOKEN_KEY = "swl_auth_token";
  var HANDLE_KEY = "swl_community_handle";

  var state = {
    token: null,
    user: null,
    category: "all",
    sort: "latest",
    composeCategory: "ideas",
    posts: [],
    openThreads: {},
  };

  var elFeed = document.getElementById("cm-feed");
  var elSignedOut = document.getElementById("cm-signed-out");
  var elComposeForm = document.getElementById("cm-compose-form");
  var elBody = document.getElementById("cm-body");
  var elHandle = document.getElementById("cm-handle");
  var elCounter = document.getElementById("cm-counter");
  var elPostBtn = document.getElementById("cm-post-btn");
  var elStatus = document.getElementById("cm-status");
  var elHeaderSignin = document.getElementById("cm-header-signin");
  var elCodeToggle = document.getElementById("cm-code-toggle");
  var elInlineAuth = document.getElementById("cm-inline-auth");
  var elAuthEmail = document.getElementById("cm-auth-email");
  var elAuthSend = document.getElementById("cm-auth-send");
  var elAuthCodeRow = document.getElementById("cm-auth-code-row");
  var elAuthCode = document.getElementById("cm-auth-code");
  var elAuthVerify = document.getElementById("cm-auth-verify");
  var elAuthStatus = document.getElementById("cm-auth-status");
  var elSignout = document.getElementById("cm-signout");

  function getStoredToken() {
    try {
      return window.localStorage.getItem(TOKEN_KEY) || window.sessionStorage.getItem(TOKEN_KEY) || null;
    } catch (_) {
      return null;
    }
  }

  function saveToken(tok) {
    state.token = tok || null;
    try {
      if (tok) {
        window.localStorage.setItem(TOKEN_KEY, tok);
      } else {
        window.localStorage.removeItem(TOKEN_KEY);
        window.sessionStorage.removeItem(TOKEN_KEY);
      }
    } catch (_) {}
  }

  function getSavedHandle() {
    try { return window.localStorage.getItem(HANDLE_KEY) || ""; } catch (_) { return ""; }
  }

  function saveHandle(h) {
    try {
      if (h) window.localStorage.setItem(HANDLE_KEY, h);
    } catch (_) {}
  }

  function setStatus(el, msg, kind) {
    if (!el) return;
    el.textContent = msg || "";
    el.classList.remove("is-err", "is-ok");
    if (kind === "err") el.classList.add("is-err");
    if (kind === "ok") el.classList.add("is-ok");
  }

  function apiFetch(path, opts) {
    var headers = Object.assign({ "Accept": "application/json" }, (opts && opts.headers) || {});
    if (state.token) headers["Authorization"] = "Bearer " + state.token;
    if (opts && opts.body && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    return fetch(API + path, {
      method: (opts && opts.method) || "GET",
      headers: headers,
      body: opts && opts.body ? JSON.stringify(opts.body) : undefined,
    }).then(function (res) {
      return res.json().catch(function () { return { ok: false, error: "Request failed." }; }).then(function (data) {
        return { status: res.status, ok: res.ok && data && data.ok !== false, data: data };
      });
    });
  }

  function relativeTime(iso) {
    var ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return "";
    var diff = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (diff < 45) return "just now";
    if (diff < 3600) return Math.floor(diff / 60) + "m ago";
    if (diff < 86400) return Math.floor(diff / 3600) + "h ago";
    if (diff < 86400 * 30) return Math.floor(diff / 86400) + "d ago";
    try {
      return new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    } catch (_) {
      return iso.slice(0, 10);
    }
  }

  function initialsFor(handle, isTeam) {
    if (isTeam) return "SW";
    var clean = String(handle || "M").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
    return clean.slice(0, 2) || "M";
  }

  function displayHandleFromUser(user) {
    if (!user) return "";
    if (user.x_username) return "@" + String(user.x_username).replace(/^@+/, "");
    var saved = getSavedHandle();
    if (saved) return "@" + saved.replace(/^@+/, "");
    return "Account";
  }

  function syncAuthUI() {
    var signedIn = !!(state.token && state.user);
    if (elSignedOut) elSignedOut.hidden = signedIn;
    if (elComposeForm) elComposeForm.hidden = !signedIn;
    if (elInlineAuth && signedIn) elInlineAuth.hidden = true;
    if (elHeaderSignin) {
      if (signedIn) {
        elHeaderSignin.textContent = displayHandleFromUser(state.user);
        elHeaderSignin.setAttribute("href", "/account/");
      } else {
        elHeaderSignin.textContent = "Sign in";
        elHeaderSignin.setAttribute("href", "/account/?next=/community/");
      }
    }
    if (elHandle && !elHandle.value) {
      var saved = getSavedHandle();
      if (saved) elHandle.value = saved;
    }
  }

  function checkSession() {
    var tok = getStoredToken();
    if (!tok) {
      state.token = null;
      state.user = null;
      syncAuthUI();
      return Promise.resolve();
    }
    state.token = tok;
    return apiFetch("/auth/me").then(function (r) {
      if (r.ok && r.data && r.data.user) {
        state.user = r.data.user;
      } else {
        saveToken(null);
        state.user = null;
      }
      syncAuthUI();
    }).catch(function () {
      syncAuthUI();
    });
  }

  function buildReplyNode(reply) {
    var item = document.createElement("div");
    item.className = "cm-reply";

    var head = document.createElement("div");
    head.className = "cm-reply-head";

    var handle = document.createElement("span");
    handle.className = "cm-handle";
    handle.textContent = "@" + reply.author_handle;
    head.appendChild(handle);

    if (reply.is_team) {
      var team = document.createElement("span");
      team.className = "cm-team-tag";
      team.textContent = "SolWhale Labs";
      head.appendChild(team);
    }

    var time = document.createElement("span");
    time.className = "cm-time";
    time.textContent = relativeTime(reply.created_at);
    head.appendChild(time);

    var body = document.createElement("p");
    body.className = "cm-reply-body";
    body.textContent = reply.body;

    item.appendChild(head);
    item.appendChild(body);
    return item;
  }

  function loadReplies(postId, listEl, statusEl) {
    listEl.textContent = "";
    setStatus(statusEl, "Loading replies...", "");
    apiFetch("/v1/community/posts/" + encodeURIComponent(postId) + "/replies").then(function (r) {
      listEl.textContent = "";
      if (!r.ok) {
        setStatus(statusEl, (r.data && r.data.error) || "Could not load replies.", "err");
        return;
      }
      var replies = (r.data && r.data.replies) || [];
      setStatus(statusEl, replies.length === 0 ? "No replies yet." : "", "");
      replies.forEach(function (rep) {
        listEl.appendChild(buildReplyNode(rep));
      });
    }).catch(function () {
      setStatus(statusEl, "Could not load replies.", "err");
    });
  }

  function buildPostCard(post) {
    var card = document.createElement("article");
    card.className = "cm-card cm-post";
    card.setAttribute("data-post-id", post.id);

    var head = document.createElement("div");
    head.className = "cm-post-head";

    var avatar = document.createElement("div");
    avatar.className = "cm-avatar" + (post.is_team ? " is-team" : "");
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = initialsFor(post.author_handle, post.is_team);
    head.appendChild(avatar);

    var meta = document.createElement("div");
    meta.className = "cm-meta";

    var authorRow = document.createElement("div");
    authorRow.className = "cm-author-row";

    var handle = document.createElement("span");
    handle.className = "cm-handle";
    handle.textContent = "@" + post.author_handle;
    authorRow.appendChild(handle);

    if (post.is_team) {
      var teamTag = document.createElement("span");
      teamTag.className = "cm-team-tag";
      teamTag.textContent = "SolWhale Labs";
      authorRow.appendChild(teamTag);
    }

    var time = document.createElement("span");
    time.className = "cm-time";
    time.textContent = relativeTime(post.created_at);
    time.title = post.created_at || "";
    authorRow.appendChild(time);

    meta.appendChild(authorRow);
    head.appendChild(meta);

    var catTag = document.createElement("span");
    catTag.className = "cm-cat-tag cat-" + post.category;
    catTag.textContent = post.category;
    head.appendChild(catTag);

    card.appendChild(head);

    var body = document.createElement("p");
    body.className = "cm-post-body";
    body.textContent = post.body;
    card.appendChild(body);

    var actions = document.createElement("div");
    actions.className = "cm-actions";

    // Upvote pill
    var voteBtn = document.createElement("button");
    voteBtn.type = "button";
    voteBtn.className = "cm-act-btn" + (post.viewer_voted ? " is-voted" : "");
    voteBtn.setAttribute("aria-pressed", post.viewer_voted ? "true" : "false");
    var voteArrow = document.createElement("span");
    voteArrow.setAttribute("aria-hidden", "true");
    voteArrow.textContent = "▲";
    var voteCount = document.createElement("span");
    voteCount.textContent = String(post.upvotes || 0);
    voteBtn.appendChild(voteArrow);
    voteBtn.appendChild(voteCount);
    voteBtn.addEventListener("click", function () {
      if (!state.token) {
        setStatus(elStatus, "Sign in to upvote posts.", "err");
        if (elInlineAuth) elInlineAuth.hidden = false;
        return;
      }
      voteBtn.disabled = true;
      apiFetch("/v1/community/posts/" + encodeURIComponent(post.id) + "/vote", { method: "POST" }).then(function (r) {
        voteBtn.disabled = false;
        if (!r.ok) {
          setStatus(elStatus, (r.data && r.data.error) || "Could not update vote.", "err");
          return;
        }
        post.upvotes = r.data.upvotes;
        post.viewer_voted = !!r.data.viewer_voted;
        voteCount.textContent = String(post.upvotes);
        voteBtn.classList.toggle("is-voted", post.viewer_voted);
        voteBtn.setAttribute("aria-pressed", post.viewer_voted ? "true" : "false");
      }).catch(function () {
        voteBtn.disabled = false;
      });
    });
    actions.appendChild(voteBtn);

    // Replies toggle pill
    var replyBtn = document.createElement("button");
    replyBtn.type = "button";
    replyBtn.className = "cm-act-btn";
    replyBtn.setAttribute("aria-expanded", "false");
    var replyLabel = document.createElement("span");
    replyLabel.textContent = "Replies (" + String(post.reply_count || 0) + ")";
    replyBtn.appendChild(replyLabel);
    actions.appendChild(replyBtn);

    var spacer = document.createElement("span");
    spacer.className = "cm-act-spacer";
    actions.appendChild(spacer);

    // Delete button if author/team
    if (post.is_author) {
      var delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "cm-act-btn cm-act-subtle cm-act-danger";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", function () {
        delBtn.disabled = true;
        apiFetch("/v1/community/posts/" + encodeURIComponent(post.id), { method: "DELETE" }).then(function (r) {
          if (r.ok) {
            card.remove();
            setStatus(elStatus, "Post removed.", "ok");
          } else {
            delBtn.disabled = false;
            setStatus(elStatus, (r.data && r.data.error) || "Could not delete post.", "err");
          }
        }).catch(function () {
          delBtn.disabled = false;
        });
      });
      actions.appendChild(delBtn);
    }

    // Report button
    var reportBtn = document.createElement("button");
    reportBtn.type = "button";
    reportBtn.className = "cm-act-btn cm-act-subtle";
    reportBtn.textContent = "Report";
    reportBtn.addEventListener("click", function () {
      if (!state.token) {
        setStatus(elStatus, "Sign in to report a post.", "err");
        if (elInlineAuth) elInlineAuth.hidden = false;
        return;
      }
      reportBtn.disabled = true;
      apiFetch("/v1/community/posts/" + encodeURIComponent(post.id) + "/report", {
        method: "POST",
        body: { reason: "Flagged from web timeline" },
      }).then(function (r) {
        if (r.ok) {
          reportBtn.textContent = "Reported";
          setStatus(elStatus, "Report received. Thanks for keeping the timeline clean.", "ok");
        } else {
          reportBtn.disabled = false;
          setStatus(elStatus, (r.data && r.data.error) || "Could not submit report.", "err");
        }
      }).catch(function () {
        reportBtn.disabled = false;
      });
    });
    actions.appendChild(reportBtn);

    card.appendChild(actions);

    // Inline thread drawer
    var thread = document.createElement("div");
    thread.className = "cm-thread";
    thread.hidden = true;

    var repliesList = document.createElement("div");
    repliesList.className = "cm-replies-list";
    thread.appendChild(repliesList);

    var threadStatus = document.createElement("p");
    threadStatus.className = "cm-reply-note";
    thread.appendChild(threadStatus);

    if (state.token && state.user) {
      var rForm = document.createElement("form");
      rForm.className = "cm-reply-form";
      var rInput = document.createElement("input");
      rInput.type = "text";
      rInput.className = "cm-reply-input";
      rInput.maxLength = 400;
      rInput.placeholder = "Write a reply...";
      rInput.setAttribute("aria-label", "Write a reply");
      var rSubmit = document.createElement("button");
      rSubmit.type = "submit";
      rSubmit.className = "cm-reply-submit";
      rSubmit.textContent = "Reply";
      rForm.appendChild(rInput);
      rForm.appendChild(rSubmit);
      rForm.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var txt = rInput.value.trim();
        if (txt.length < 2) {
          setStatus(threadStatus, "Reply must be at least 2 characters.", "err");
          return;
        }
        rSubmit.disabled = true;
        var handleVal = elHandle ? elHandle.value.trim() : "";
        apiFetch("/v1/community/posts/" + encodeURIComponent(post.id) + "/replies", {
          method: "POST",
          body: { body: txt, handle: handleVal || undefined },
        }).then(function (r) {
          rSubmit.disabled = false;
          if (!r.ok) {
            setStatus(threadStatus, (r.data && r.data.error) || "Could not post reply.", "err");
            return;
          }
          rInput.value = "";
          setStatus(threadStatus, "", "");
          if (r.data && r.data.reply) {
            repliesList.appendChild(buildReplyNode(r.data.reply));
          }
          post.reply_count = r.data.reply_count || ((post.reply_count || 0) + 1);
          replyLabel.textContent = "Replies (" + String(post.reply_count) + ")";
        }).catch(function () {
          rSubmit.disabled = false;
          setStatus(threadStatus, "Could not post reply.", "err");
        });
      });
      thread.appendChild(rForm);
    }

    replyBtn.addEventListener("click", function () {
      var opening = thread.hidden;
      thread.hidden = !opening;
      replyBtn.setAttribute("aria-expanded", opening ? "true" : "false");
      if (opening) {
        loadReplies(post.id, repliesList, threadStatus);
      }
    });

    card.appendChild(thread);
    return card;
  }

  function renderFeed() {
    if (!elFeed) return;
    elFeed.textContent = "";
    if (!state.posts.length) {
      var empty = document.createElement("div");
      empty.className = "cm-card cm-empty";
      empty.textContent = "No posts in this category yet. Start the conversation above.";
      elFeed.appendChild(empty);
      return;
    }
    state.posts.forEach(function (post) {
      elFeed.appendChild(buildPostCard(post));
    });
  }

  function loadPosts() {
    if (!elFeed) return;
    var q = "?category=" + encodeURIComponent(state.category) + "&sort=" + encodeURIComponent(state.sort) + "&limit=30";
    apiFetch("/v1/community/posts" + q).then(function (r) {
      if (!r.ok) {
        elFeed.textContent = "";
        var err = document.createElement("div");
        err.className = "cm-card cm-empty";
        err.textContent = (r.data && r.data.error) || "Could not load timeline right now.";
        elFeed.appendChild(err);
        return;
      }
      state.posts = (r.data && r.data.posts) || [];
      renderFeed();
    }).catch(function () {
      elFeed.textContent = "";
      var err = document.createElement("div");
      err.className = "cm-card cm-empty";
      err.textContent = "Timeline is temporarily unreachable. Refresh to retry.";
      elFeed.appendChild(err);
    });
  }

  // Composer category buttons
  document.querySelectorAll("[data-compose-cat]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.composeCategory = btn.getAttribute("data-compose-cat") || "ideas";
      document.querySelectorAll("[data-compose-cat]").forEach(function (b) {
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
    });
  });

  // Live char counter
  if (elBody && elCounter) {
    elBody.addEventListener("input", function () {
      var n = elBody.value.trim().length;
      elCounter.textContent = String(n) + " / 600";
      elCounter.classList.toggle("is-warn", n >= 520 && n <= 600);
      elCounter.classList.toggle("is-over", n > 600);
      if (elPostBtn) elPostBtn.disabled = n < 3 || n > 600;
    });
  }

  // Submit new post
  if (elComposeForm) {
    elComposeForm.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var txt = elBody ? elBody.value.trim() : "";
      if (txt.length < 3 || txt.length > 600) {
        setStatus(elStatus, "Post must be between 3 and 600 characters.", "err");
        return;
      }
      var handleVal = elHandle ? elHandle.value.trim() : "";
      if (handleVal) saveHandle(handleVal.replace(/^@+/, ""));
      if (elPostBtn) elPostBtn.disabled = true;
      setStatus(elStatus, "Publishing...", "");

      apiFetch("/v1/community/posts", {
        method: "POST",
        body: { category: state.composeCategory, body: txt, handle: handleVal || undefined },
      }).then(function (r) {
        if (elPostBtn) elPostBtn.disabled = false;
        if (!r.ok) {
          setStatus(elStatus, (r.data && r.data.error) || "Could not publish post.", "err");
          return;
        }
        if (elBody) elBody.value = "";
        if (elCounter) elCounter.textContent = "0 / 600";
        if (elPostBtn) elPostBtn.disabled = true;
        setStatus(elStatus, "Posted to timeline.", "ok");
        if (state.category === "all" || state.category === state.composeCategory) {
          state.posts.unshift(r.data.post);
          renderFeed();
        } else {
          loadPosts();
        }
      }).catch(function () {
        if (elPostBtn) elPostBtn.disabled = false;
        setStatus(elStatus, "Could not publish post.", "err");
      });
    });
  }

  // Filter buttons
  document.querySelectorAll("[data-filter-cat]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.category = btn.getAttribute("data-filter-cat") || "all";
      document.querySelectorAll("[data-filter-cat]").forEach(function (b) {
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
      loadPosts();
    });
  });

  // Sort buttons
  document.querySelectorAll("[data-sort]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.sort = btn.getAttribute("data-sort") || "latest";
      document.querySelectorAll("[data-sort]").forEach(function (b) {
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
      loadPosts();
    });
  });

  // Inline 6-digit email code sign-in
  if (elCodeToggle && elInlineAuth) {
    elCodeToggle.addEventListener("click", function () {
      elInlineAuth.hidden = !elInlineAuth.hidden;
      if (!elInlineAuth.hidden && elAuthEmail) elAuthEmail.focus();
    });
  }

  if (elAuthSend && elAuthEmail) {
    elAuthSend.addEventListener("click", function () {
      var email = elAuthEmail.value.trim().toLowerCase();
      if (!email || !email.includes("@")) {
        setStatus(elAuthStatus, "Enter a valid email address.", "err");
        return;
      }
      elAuthSend.disabled = true;
      setStatus(elAuthStatus, "Sending 6-digit code...", "");
      apiFetch("/auth/request-code", { method: "POST", body: { email: email } }).then(function (r) {
        elAuthSend.disabled = false;
        if (!r.ok) {
          setStatus(elAuthStatus, (r.data && r.data.error) || "Could not send code.", "err");
          return;
        }
        setStatus(elAuthStatus, "Code sent. Check your inbox and enter the 6 digits.", "ok");
        if (elAuthCodeRow) elAuthCodeRow.hidden = false;
        if (elAuthCode) elAuthCode.focus();
      }).catch(function () {
        elAuthSend.disabled = false;
        setStatus(elAuthStatus, "Could not send code.", "err");
      });
    });
  }

  if (elAuthVerify && elAuthCode && elAuthEmail) {
    elAuthVerify.addEventListener("click", function () {
      var email = elAuthEmail.value.trim().toLowerCase();
      var code = elAuthCode.value.replace(/D/g, "");
      if (code.length !== 6) {
        setStatus(elAuthStatus, "Enter the 6-digit code from your email.", "err");
        return;
      }
      elAuthVerify.disabled = true;
      setStatus(elAuthStatus, "Signing in...", "");
      apiFetch("/auth/verify-code", { method: "POST", body: { email: email, code: code } }).then(function (r) {
        elAuthVerify.disabled = false;
        if (!r.ok || !r.data || !r.data.token) {
          setStatus(elAuthStatus, (r.data && r.data.error) || "Invalid or expired code.", "err");
          return;
        }
        saveToken(r.data.token);
        state.user = r.data.user || {};
        setStatus(elAuthStatus, "", "");
        syncAuthUI();
        loadPosts();
      }).catch(function () {
        elAuthVerify.disabled = false;
        setStatus(elAuthStatus, "Could not sign in.", "err");
      });
    });
  }

  if (elSignout) {
    elSignout.addEventListener("click", function () {
      saveToken(null);
      state.user = null;
      syncAuthUI();
      loadPosts();
    });
  }

  // Boot
  checkSession().then(loadPosts);
})();
