
/* =========================================
   MASTI SOCIAL MEDIA - COMPLETE SCRIPT
   ========================================= */

const SUPABASE_URL = "https://zlgyrmtheipqymldawur.supabase.co";
const SUPABASE_KEY = "sb_publishable_Psf4o3l6DtKoSdH6DKROUA_9M_Nqc8r";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

let currentUser = null;
let currentPosts = [];
let followingIds = new Set();
let currentStories = [];
let storyIndex = 0;
let activeChatUser = null;
let pendingFollowIds = new Set();

const $ = id => document.getElementById(id);

// =========================================
// HELPERS
// =========================================

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function notify(message) {
  alert(message);
}

function usernameOf(profile) {
  return profile?.username || "Masti User";
}

function getErrorMessage(error) {
  return error?.message || "Something went wrong.";
}

// =========================================
// AUTHENTICATION
// =========================================

async function login() {
  const username = $("username")?.value.trim();
  const email = $("email")?.value.trim();
  const password = $("password")?.value;

  if (!username || !email || !password) {
    return notify("Please fill all fields.");
  }

  if (password.length < 8) {
    return notify("Password must be at least 8 characters.");
  }

  try {
    const { data, error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: {
        data: { username }
      }
    });

    if (error) throw error;

    if (!data.session) {
      notify("Account created. Please verify your email, then login.");
      return;
    }

    currentUser = data.user;

    await ensureProfile(username);
    await initializeApp();

    notify("Welcome to MASTI!");

  } catch (error) {
    notify(getErrorMessage(error));
  }
}

async function signIn() {
  const email = $("email")?.value.trim();
  const password = $("password")?.value;

  if (!email || !password) {
    return notify("Enter email and password.");
  }

  try {
    const { data, error } =
      await supabaseClient.auth.signInWithPassword({
        email,
        password
      });

    if (error) throw error;

    currentUser = data.user;

    await ensureProfile();
    await initializeApp();

  } catch (error) {
    notify(getErrorMessage(error));
  }
}

async function ensureProfile(username = "") {
  if (!currentUser) return;

  const { data, error } = await supabaseClient
    .from("profiles")
    .select("id, username")
    .eq("id", currentUser.id)
    .maybeSingle();

  if (error) throw error;

  if (!data) {
    const name =
      username ||
      currentUser.user_metadata?.username ||
      currentUser.email?.split("@")[0] ||
      "mastiuser";

    const { error: insertError } = await supabaseClient
      .from("profiles")
      .insert({
        id: currentUser.id,
        username: name
      });

    if (insertError) throw insertError;
  }
}

async function logout() {
  try {
    const { error } = await supabaseClient.auth.signOut();

    if (error) throw error;

    currentUser = null;
    currentPosts = [];
    followingIds.clear();

    location.reload();

  } catch (error) {
    notify(getErrorMessage(error));
  }
}

// =========================================
// APP INITIALIZATION
// =========================================

async function initializeApp() {
  if (!currentUser) return;

  // Important: HTML uses the hidden attribute.
  if ($("authSection")) $("authSection").hidden = true;
  if ($("appSection")) $("appSection").hidden = false;

  try {
    await loadFollowingIds();
    await loadStories();
    await loadPosts();
    await loadProfile();

    showPage("home", false);

  } catch (error) {
    console.error("Initialization error:", error);
    notify(getErrorMessage(error));
  }
}

async function checkSession() {
  try {
    const { data, error } =
      await supabaseClient.auth.getSession();

    if (error) throw error;

    if (data.session) {
      currentUser = data.session.user;
      await ensureProfile();
      await initializeApp();
    }
  } catch (error) {
    console.error("Session error:", error);
  }
}

// =========================================
// NAVIGATION
// =========================================

async function showPage(page, loadData = true) {
  if (page !== "reels") stopReels();
  const pages = [
    "homePage",
    "createPage",
    "explorePage",
    "reelsPage",
    "profilePage",
    "messagesPage",
    "notificationsPage"
  ];

  pages.forEach(id => {
    if ($(id)) $(id).hidden = true;
  });

  const target = $(page + "Page");

  if (target) target.hidden = false;

  if (!loadData || !currentUser) return;

  try {
    if (page === "home") {
      await loadStories();
      await loadPosts();
    }

    if (page === "explore") await loadExplore();
    if (page === "reels") await loadReels();
    if (page === "profile") await loadProfile();

  } catch (error) {
    notify(getErrorMessage(error));
  }
}

// =========================================
// DIRECT MESSAGES
// =========================================

async function openChat(userId) {
  if (!currentUser || !userId || userId === currentUser.id) return;
  activeChatUser = userId;
  showPage("messages", false);
  $("chatTitle").textContent = "Conversation";
  $("chatUserId").textContent = "Loading user...";
  $("messagesArea").innerHTML = '<p class="messages-empty">Loading messages...</p>';
  $("messageInput").disabled = true;
  $("sendMessageButton").disabled = true;
  try {
    const { data: profile, error: profileError } = await supabaseClient
      .from("profiles").select("id,username").eq("id", userId).maybeSingle();
    if (profileError) throw profileError;
    if (!profile) throw new Error("This user profile could not be found.");
    $("chatTitle").textContent = "@" + usernameOf(profile);
    $("chatUserId").textContent = "User ID: " + userId;
    $("messageInput").disabled = false;
    $("sendMessageButton").disabled = false;
    await loadChatMessages();
    $("messageInput").focus();
  } catch (error) {
    $("messagesArea").textContent = getErrorMessage(error) + " Run messaging_setup.sql in Supabase if the messages table is missing.";
  }
}

async function loadChatMessages() {
  if (!currentUser || !activeChatUser) return;
  const { data, error } = await supabaseClient.from("messages")
    .select("id,sender_id,receiver_id,body,created_at")
    .or(`and(sender_id.eq.${currentUser.id},receiver_id.eq.${activeChatUser}),and(sender_id.eq.${activeChatUser},receiver_id.eq.${currentUser.id})`)
    .order("created_at", {ascending:true})
    .limit(200);
  if (error) throw error;
  const area = $("messagesArea");
  if (!data || !data.length) {
    area.innerHTML = '<p class="messages-empty">No messages yet. Say hello!</p>';
    return;
  }
  area.innerHTML = data.map(message => {
    const mine = message.sender_id === currentUser.id;
    const date = message.created_at ? new Date(message.created_at).toLocaleString() : "";
    return `<div class="message-line ${mine ? "mine" : "theirs"}"><div class="message-bubble">${escapeHTML(message.body)}<small>${escapeHTML(date)}</small></div></div>`;
  }).join("");
  area.scrollTop = area.scrollHeight;
}

async function sendMessage(event) {
  if (event) event.preventDefault();
  const body = $("messageInput")?.value.trim();
  if (!currentUser || !activeChatUser || !body) return;
  const button = $("sendMessageButton");
  button.disabled = true;
  try {
    const { error } = await supabaseClient.from("messages").insert({
      sender_id: currentUser.id,
      receiver_id: activeChatUser,
      body
    });
    if (error) throw error;
    $("messageInput").value = "";
    await loadChatMessages();
  } catch (error) {
    notify(getErrorMessage(error) + " Check messaging_setup.sql and Supabase permissions.");
  } finally {
    button.disabled = false;
  }
}

// =========================================
// FOLLOW SYSTEM
// =========================================

async function loadFollowingIds() {
  if (!currentUser) return;
  followingIds.clear();
  pendingFollowIds.clear();
  const { data, error } = await supabaseClient.from("user_follows")
    .select("following_id").eq("follower_id", currentUser.id);
  if (error) { console.error(error); return; }
  (data || []).forEach(row => followingIds.add(row.following_id));
  const { data: requests, error: requestError } = await supabaseClient.from("follow_requests")
    .select("followed_id").eq("requester_id", currentUser.id);
  if (requestError) { console.warn(requestError); return; }
  (requests || []).forEach(row => pendingFollowIds.add(row.followed_id));
}

async function toggleFollow(userId) {
  if (!currentUser || userId === currentUser.id) return;
  try {
    if (followingIds.has(userId)) {
      const { error } = await supabaseClient.from("user_follows").delete()
        .eq("follower_id", currentUser.id).eq("following_id", userId);
      if (error) throw error;
      followingIds.delete(userId);
      notify("Unfollowed.");
    } else if (pendingFollowIds.has(userId)) {
      const { error } = await supabaseClient.from("follow_requests").delete()
        .eq("requester_id", currentUser.id).eq("followed_id", userId);
      if (error) throw error;
      pendingFollowIds.delete(userId);
      notify("Follow request cancelled.");
    } else {
      const { data: target, error: profileError } = await supabaseClient.from("profiles")
        .select("is_private").eq("id", userId).maybeSingle();
      if (profileError) throw profileError;
      if (!target) throw new Error("User profile not found.");
      if (target.is_private) {
        const { error } = await supabaseClient.from("follow_requests").insert({
          requester_id: currentUser.id, followed_id: userId
        });
        if (error) throw error;
        pendingFollowIds.add(userId);
        notify("Follow request sent. Posts appear after approval.");
      } else {
        const { error } = await supabaseClient.from("user_follows").insert({
          follower_id: currentUser.id, following_id: userId
        });
        if (error) throw error;
        followingIds.add(userId);
        notify("Following now.");
      }
    }
    await refreshCurrentPage();
  } catch (error) { notify(getErrorMessage(error)); }
}

async function loadFollowRequests() {
  if (!currentUser) return;
  const panel = $("followRequestsPanel"), list = $("followRequestsItems");
  if (!panel || !list) return;
  panel.hidden = false;
  list.innerHTML = "<p>Loading requests...</p>";
  try {
    const { data, error } = await supabaseClient.from("follow_requests")
      .select("requester_id,created_at,requester:profiles!follow_requests_requester_id_fkey(id,username)")
      .eq("followed_id", currentUser.id).order("created_at", {ascending:false});
    if (error) throw error;
    if (!data?.length) { list.innerHTML = "<p>No pending follow requests.</p>"; return; }
    list.innerHTML = data.map(item => {
      const name = usernameOf(item.requester), id = escapeHTML(item.requester_id);
      return `<div class="follow-user-row">
        <button type="button" class="follow-user-open" onclick="openUserProfile('${id}')">
          <span class="follow-user-avatar">${escapeHTML(name.slice(0,1).toUpperCase())}</span>
          <span><strong>@${escapeHTML(name)}</strong><small>ID: ${id}</small></span>
        </button>
        <div class="follow-row-actions">
          <button type="button" class="follow-user-action" onclick="acceptFollowRequest('${id}')">Accept</button>
          <button type="button" class="follow-message-action" onclick="rejectFollowRequest('${id}')">Reject</button>
        </div>
      </div>`;
    }).join("");
  } catch (error) { list.textContent = getErrorMessage(error) + " Run private_follow_setup.sql in Supabase."; }
}

async function acceptFollowRequest(requesterId) {
  if (!currentUser || !requesterId) return;
  try {
    const { error: followError } = await supabaseClient.from("user_follows").insert({
      follower_id: requesterId, following_id: currentUser.id
    });
    if (followError && !String(followError.message || "").toLowerCase().includes("duplicate")) throw followError;
    const { error } = await supabaseClient.from("follow_requests").delete()
      .eq("requester_id", requesterId).eq("followed_id", currentUser.id);
    if (error) throw error;
    await loadFollowRequests();
    await loadProfile(currentUser.id);
    notify("Follow request accepted.");
  } catch (error) { notify(getErrorMessage(error)); }
}

async function rejectFollowRequest(requesterId) {
  if (!currentUser || !requesterId) return;
  try {
    const { error } = await supabaseClient.from("follow_requests").delete()
      .eq("requester_id", requesterId).eq("followed_id", currentUser.id);
    if (error) throw error;
    await loadFollowRequests();
    notify("Follow request rejected.");
  } catch (error) { notify(getErrorMessage(error)); }
}

function closeFollowRequests() {
  if ($("followRequestsPanel")) $("followRequestsPanel").hidden = true;
}

// =========================================
// CREATE POST
// =========================================

async function createPost() {
  if (!currentUser) {
    return notify("Please login first.");
  }

  const caption = $("postText")?.value.trim() || "";
  const file = $("postImage")?.files?.[0];

  if (!file) {
    return notify("Please select a photo or video.");
  }

  if (!file.type.startsWith("image/") &&
      !file.type.startsWith("video/")) {
    return notify("Only image and video files are allowed.");
  }

  if (file.size > 50 * 1024 * 1024) {
    return notify("File size must be under 50 MB.");
  }

  const button = document.querySelector(
    "#createPage .primary-btn"
  );

  if (button) button.disabled = true;

  try {
    const extension = file.name.split(".").pop();

    const filePath =
      currentUser.id + "/" +
      Date.now() + "." + extension;

    const { error: uploadError } =
      await supabaseClient.storage
        .from("masti-posts")
        .upload(filePath, file);

    if (uploadError) throw uploadError;

    const { data: urlData } =
      supabaseClient.storage
        .from("masti-posts")
        .getPublicUrl(filePath);

    const { error } = await supabaseClient
      .from("posts")
      .insert({
        user_id: currentUser.id,
        caption: caption,
        media_url: urlData.publicUrl,
        media_type: file.type.startsWith("video/")
          ? "video"
          : "image"
      });

    if (error) throw error;

    $("postText").value = "";
    $("postImage").value = "";

    notify("Post published successfully!");

    await showPage("home");

  } catch (error) {
    notify(getErrorMessage(error));
  } finally {
    if (button) button.disabled = false;
  }
}

// =========================================
// FETCH POSTS
// =========================================

async function signPostMedia(posts) {
  return Promise.all((posts || []).map(async post => {
    const copy = { ...post };
    try {
      const marker = "/storage/v1/object/public/masti-posts/";
      const at = String(copy.media_url || "").indexOf(marker);
      if (at >= 0) {
        const objectPath = decodeURIComponent(String(copy.media_url).slice(at + marker.length));
        const { data, error } = await supabaseClient.storage.from("masti-posts").createSignedUrl(objectPath, 3600);
        if (!error && data?.signedUrl) copy.media_url = data.signedUrl;
      }
    } catch (error) { console.warn("Could not sign post media:", error); }
    return copy;
  }));
}

async function getPosts() {
  const { data, error } = await supabaseClient
    .from("posts")
    .select(`*, profiles:user_id(username)`)
    .order("created_at", { ascending: false });
  if (error) throw error;
  currentPosts = await signPostMedia(data || []);
  return currentPosts;
}

// =========================================
// POST CARD
// =========================================

function makePostCard(post) {
  const username = usernameOf(post.profiles);
  const isMine = post.user_id === currentUser?.id;
  const isFollowing = followingIds.has(post.user_id);
  const isRequested = pendingFollowIds.has(post.user_id);

  const media = post.media_type === "video"
    ? `<video src="${escapeHTML(post.media_url)}"
        controls playsinline class="post-media"></video>`
    : `<img src="${escapeHTML(post.media_url)}"
        class="post-media" loading="lazy">`;

  return `
    <article class="post-card" id="post-${post.id}">

      <div class="post-header">
        <strong>${escapeHTML(username)}</strong>

        ${!isMine ? `
          <button onclick="toggleFollow('${post.user_id}')">
            ${isFollowing ? "Following" : (isRequested ? "Requested" : "Follow")}
          </button>
        ` : ""}

        ${isMine ? `
          <button onclick="deletePost('${post.id}')">
            Delete
          </button>
        ` : ""}
      </div>

      ${media}

      <div class="post-content">

        <div class="post-actions">
          <button data-like-button
            onclick="toggleLike('${post.id}')">
            🤍 Like
          </button>

          <button onclick="toggleComments('${post.id}')">
            💬 Comment
          </button>

          <button onclick="sharePost('${post.id}')">
            ↗ Share
          </button>
        </div>

        <p class="post-caption">
          <strong>${escapeHTML(username)}</strong>
          ${escapeHTML(post.caption || "")}
        </p>

        <div id="comments-${post.id}" class="comments-area hidden">

          <div id="comment-list-${post.id}"></div>

          <input
            id="comment-input-${post.id}"
            placeholder="Write a comment..."
          >

          <button onclick="addComment('${post.id}')">
            Send
          </button>

        </div>

        <small>${new Date(post.created_at).toLocaleString()}</small>

      </div>
    </article>
  `;
}

// =========================================
// LOAD HOME FEED
// =========================================

async function loadPosts() {
  if (!currentUser) return;

  const feed = $("feed");
  if (!feed) return;

  feed.innerHTML = "<p>Loading posts...</p>";

  try {
    currentPosts = await getPosts();

    if (!currentPosts.length) {
      feed.innerHTML =
        "<p>No posts yet. Be the first to post!</p>";
      return;
    }

    feed.innerHTML = currentPosts
      .map(makePostCard)
      .join("");

    await loadLikeStates();

  } catch (error) {
    feed.innerHTML = "<p>Unable to load posts.</p>";
    console.error(error);
  }
}

// =========================================
// DELETE POST
// =========================================

async function deletePost(postId) {
  if (!confirm("Are you sure you want to delete this post?")) {
    return;
  }

  try {
    const { error } = await supabaseClient
      .from("posts")
      .delete()
      .eq("id", postId)
      .eq("user_id", currentUser.id);

    if (error) throw error;

    notify("Post deleted successfully.");

    await loadPosts();
    await loadProfile();

  } catch (error) {
    notify(getErrorMessage(error));
  }
}

// =========================================
// LIKE SYSTEM
// =========================================

async function toggleLike(postId) {
  if (!currentUser) return;

  try {
    const { data: existing, error: findError } =
      await supabaseClient
        .from("likes")
        .select("id")
        .eq("post_id", postId)
        .eq("user_id", currentUser.id)
        .maybeSingle();

    if (findError) throw findError;

    if (existing) {
      const { error } = await supabaseClient
        .from("likes")
        .delete()
        .eq("id", existing.id);

      if (error) throw error;

    } else {
      const { error } = await supabaseClient
        .from("likes")
        .insert({
          post_id: postId,
          user_id: currentUser.id
        });

      if (error) throw error;
    }

    await loadLikeStates();

  } catch (error) {
    notify(getErrorMessage(error));
  }
}

async function loadLikeStates() {
  if (!currentUser) return;

  const { data, error } = await supabaseClient
    .from("likes")
    .select("post_id")
    .eq("user_id", currentUser.id);

  if (error) {
    console.error(error);
    return;
  }

  const liked = new Set(
    (data || []).map(item => item.post_id)
  );

  document.querySelectorAll(".post-card").forEach(card => {
    const postId = card.id.replace("post-", "");
    const button = card.querySelector("[data-like-button]");

    if (button) {
      button.textContent = liked.has(postId)
        ? "❤️ Liked"
        : "🤍 Like";
    }
  });
}

// =========================================
// COMMENTS
// =========================================

async function toggleComments(postId) {
  const area = $("comments-" + postId);
  if (!area) return;

  area.classList.toggle("hidden");

  if (!area.classList.contains("hidden")) {
    await loadComments(postId);
  }
}

async function loadComments(postId) {
  const list = $("comment-list-" + postId);
  if (!list) return;

  const { data, error } = await supabaseClient
    .from("comments")
    .select(`
      *,
      profiles:user_id(username)
    `)
    .eq("post_id", postId)
    .order("created_at", { ascending: true });

  if (error) {
    list.textContent = getErrorMessage(error);
    return;
  }

  list.innerHTML = (data || []).map(comment => `
    <p>
      <strong>${escapeHTML(usernameOf(comment.profiles))}</strong>
      ${escapeHTML(comment.content || "")}
    </p>
  `).join("");
}

async function addComment(postId) {
  const input = $("comment-input-" + postId);
  const content = input?.value.trim();

  if (!content) return;

  try {
    const { error } = await supabaseClient
      .from("comments")
      .insert({
        post_id: postId,
        user_id: currentUser.id,
        content
      });

    if (error) throw error;

    input.value = "";
    await loadComments(postId);

  } catch (error) {
    notify(getErrorMessage(error));
  }
}

// =========================================
// SHARE POST
// =========================================

async function sharePost(postId) {
  const link = location.origin +
    location.pathname + "?post=" + encodeURIComponent(postId);

  try {
    if (navigator.share) {
      await navigator.share({
        title: "MASTI Post",
        text: "Check out this post on MASTI!",
        url: link
      });
    } else if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(link);
      notify("Post link copied!");
    } else {
      prompt("Copy this link:", link);
    }
  } catch (error) {
    if (error.name !== "AbortError") {
      notify(getErrorMessage(error));
    }
  }
}

// =========================================
// EXPLORE
// =========================================

async function loadExplore() {
  const container = $("exploreFeed");
  const results = $("exploreSearchResults");
  if (!container) return;

  if (results) {
    results.hidden = true;
    results.innerHTML = "";
  }
  container.innerHTML = "<p>Loading Explore...</p>";

  try {
    const posts = await getPosts();
    container.innerHTML = posts.length
      ? posts.map(makeExploreTile).join("")
      : "<p>No posts available.</p>";
  } catch (error) {
    container.textContent = getErrorMessage(error);
  }
}

function makeExploreTile(post) {
  const id = escapeHTML(post.id);
  const media = post.media_type === "video"
    ? `<video class="explore-tile-media" src="${escapeHTML(post.media_url)}"
         muted playsinline preload="metadata"></video><span class="explore-video-mark">▶</span>`
    : `<img class="explore-tile-media" src="${escapeHTML(post.media_url)}"
         alt="Explore post" loading="lazy">`;
  return `<button type="button" class="explore-tile"
      onclick="openExploreVideo('${id}','${post.media_type === "video" ? "video" : "image"}')"
      aria-label="Open post">${media}</button>`;
}

function openExploreVideo(urlOrId, type) {
  // Find the selected post by ID; this avoids putting media URLs into inline handlers.
  const post = currentPosts.find(item => String(item.id) === String(urlOrId));
  if (!post) return;
  const viewer = $("exploreVideoViewer");
  const video = $("exploreViewerVideo");
  if (!viewer || !video) return;

  if (post.media_type === "video") {
    video.src = post.media_url;
    video.hidden = false;
    video.play().catch(() => {});
  } else {
    video.pause();
    video.removeAttribute("src");
    video.hidden = true;
    const image = document.createElement("img");
    image.className = "explore-viewer-image";
    image.src = post.media_url;
    image.alt = "Explore post";
    viewer.querySelector(".explore-viewer-image")?.remove();
    viewer.appendChild(image);
  }
  viewer.hidden = false;
  document.body.classList.add("explore-viewer-open");
}

function closeExploreVideo(event) {
  if (event && event.target?.id !== "exploreVideoViewer") return;
  const viewer = $("exploreVideoViewer");
  const video = $("exploreViewerVideo");
  if (video) {
    video.pause();
    video.removeAttribute("src");
  }
  viewer?.querySelector(".explore-viewer-image")?.remove();
  if (viewer) viewer.hidden = true;
  document.body.classList.remove("explore-viewer-open");
}

async function searchExploreUsers() {
  const query = $("exploreSearchInput")?.value.trim() || "";
  const results = $("exploreSearchResults");
  const feed = $("exploreFeed");
  if (!results || !feed) return;

  if (!query) {
    results.hidden = true;
    await loadExplore();
    return;
  }

  results.hidden = false;
  results.innerHTML = "<p>Searching users...</p>";
  feed.hidden = true;

  try {
    let request = supabaseClient.from("profiles").select("id, username, avatar_url").limit(30);
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (uuidPattern.test(query)) {
      request = request.eq("id", query);
    } else {
      request = request.ilike("username", "%" + query.replace(/[%_]/g, "\\$&") + "%");
    }

    const { data, error } = await request;
    if (error) throw error;

    results.innerHTML = (data || []).length ? data.map(user => `
      <div class="explore-user-result">
        <div class="explore-user-avatar">${user.avatar_url
          ? `<img src="${escapeHTML(user.avatar_url)}" alt="${escapeHTML(user.username || "user")} profile picture" loading="lazy">`
          : `<span>${escapeHTML((user.username || "M").slice(0,1).toUpperCase())}</span>`}</div>
        <div class="explore-user-details" role="button" tabindex="0" onclick="openUserProfile('${escapeHTML(user.id)}')">
          <strong>@${escapeHTML(user.username || "user")}</strong>
          <small>ID: ${escapeHTML(user.id)}</small>
        </div>
        ${user.id === currentUser?.id ? '<span class="explore-you-label">You</span>' : `
          <button type="button" onclick="toggleFollow('${escapeHTML(user.id)}')">
            ${followingIds.has(user.id) ? "Following" : "Follow"}
          </button>`}
      </div>`).join("") : "<p class='explore-no-results'>No users found.</p>";
  } catch (error) {
    results.textContent = getErrorMessage(error);
  }
}

// =========================================
// REELS
// =========================================

let reelsObserver = null;

function makeReelCard(post) {
  const username = usernameOf(post.profiles);
  const isMine = post.user_id === currentUser?.id;
  const isFollowing = followingIds.has(post.user_id);
  const isRequested = pendingFollowIds.has(post.user_id);
  const caption = post.caption ? `<p class="reel-caption">${escapeHTML(post.caption)}</p>` : "";
  return `
    <article class="reel-card post-card" id="post-${escapeHTML(post.id)}" data-reel-card>
      <video class="reel-video" src="${escapeHTML(post.media_url)}" playsinline muted loop preload="metadata"></video>
      <div class="reel-shade"></div>
      <div class="reel-topline">
        <span class="reel-brand">MASTI <small>REELS</small></span>
        <button class="reel-sound-btn" type="button" onclick="toggleReelMute(this)" aria-label="Turn sound on">🔇</button>
      </div>
      <div class="reel-bottom">
        <div class="reel-author-row">
          <strong>@${escapeHTML(username)}</strong>
          ${!isMine ? `<button class="reel-follow-btn" onclick="toggleFollow('${escapeHTML(post.user_id)}')">${isFollowing ? "Following" : "Follow"}</button>` : `<button class="reel-follow-btn" onclick="deletePost('${escapeHTML(post.id)}')">Delete</button>`}
        </div>
        ${caption}
      </div>
      <div class="reel-actions">
        <button data-like-button onclick="toggleLike('${escapeHTML(post.id)}')">🤍<small>Like</small></button>
        <button onclick="toggleComments('${escapeHTML(post.id)}')">💬<small>Comment</small></button>
        <button onclick="sharePost('${escapeHTML(post.id)}')">↗<small>Share</small></button>
      </div>
      <div class="reel-comments hidden" id="comments-${escapeHTML(post.id)}">
        <div id="comment-list-${escapeHTML(post.id)}"></div>
        <div class="reel-comment-entry">
          <input id="comment-input-${escapeHTML(post.id)}" placeholder="Add a comment..." maxlength="500">
          <button onclick="addComment('${escapeHTML(post.id)}')">Send</button>
        </div>
      </div>
      <button class="reel-play-toggle" type="button" onclick="toggleReelPlayback(this)" aria-label="Pause video">Ⅱ</button>
    </article>`;
}

function stopReels() {
  if (reelsObserver) {
    reelsObserver.disconnect();
    reelsObserver = null;
  }
  document.querySelectorAll("#reelsFeed video").forEach(video => video.pause());
}

function setupReelPlayback() {
  if (reelsObserver) reelsObserver.disconnect();
  const cards = document.querySelectorAll("#reelsFeed [data-reel-card]");
  if (!cards.length) return;
  if (!("IntersectionObserver" in window)) {
    cards.forEach(card => {
      const video = card.querySelector("video");
      video?.play().catch(() => {});
    });
    return;
  }
  reelsObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      const video = entry.target.querySelector("video");
      if (!video) return;
      if (entry.isIntersecting && entry.intersectionRatio >= 0.65) {
        document.querySelectorAll("#reelsFeed video").forEach(other => {
          if (other !== video) other.pause();
        });
        video.play().catch(() => {});
      } else {
        video.pause();
      }
    });
  }, { threshold: [0, 0.35, 0.65, 1] });
  cards.forEach(card => reelsObserver.observe(card));
}

function toggleReelMute(button) {
  const video = button.closest(".reel-card")?.querySelector("video");
  if (!video) return;
  video.muted = !video.muted;
  button.textContent = video.muted ? "🔇" : "🔊";
  button.setAttribute("aria-label", video.muted ? "Turn sound on" : "Mute video");
}

function toggleReelPlayback(button) {
  const video = button.closest(".reel-card")?.querySelector("video");
  if (!video) return;
  if (video.paused) {
    video.play().catch(() => {});
    button.textContent = "Ⅱ";
    button.setAttribute("aria-label", "Pause video");
  } else {
    video.pause();
    button.textContent = "▶";
    button.setAttribute("aria-label", "Play video");
  }
}

async function uploadMastiReel() {
  if (!currentUser) return notify("पहले MASTI में Login करें।");
  const input = $("reelVideoFile");
  const captionInput = $("reelVideoCaption");
  const file = input?.files?.[0];
  const caption = captionInput?.value.trim() || "";
  if (!file) return notify("पहले वीडियो चुनें।");
  if (!file.type.startsWith("video/")) return notify("केवल वीडियो फ़ाइल Upload करें।");
  if (file.size > 50 * 1024 * 1024) return notify("वीडियो 50 MB से छोटी होनी चाहिए।");

  const button = document.querySelector(".masti-reel-upload button");
  if (button) { button.disabled = true; button.textContent = "Uploading..."; }
  try {
    const rawExt = (file.name.split(".").pop() || "mp4").toLowerCase();
    const extension = /^[a-z0-9]{2,5}$/.test(rawExt) ? rawExt : "mp4";
    const filePath = `${currentUser.id}/${Date.now()}-${Math.random().toString(36).slice(2,8)}.${extension}`;
    const { error: uploadError } = await supabaseClient.storage
      .from("masti-posts")
      .upload(filePath, file, { contentType: file.type, cacheControl: "3600", upsert: false });
    if (uploadError) throw uploadError;

    const { data: urlData } = supabaseClient.storage.from("masti-posts").getPublicUrl(filePath);
    const { error: insertError } = await supabaseClient.from("posts").insert({
      user_id: currentUser.id,
      caption,
      media_url: urlData.publicUrl,
      media_type: "video"
    });
    if (insertError) throw insertError;

    input.value = "";
    captionInput.value = "";
    notify("आपकी Reel MASTI पर Publish हो गई!");
    await loadReels();
  } catch (error) {
    console.error("Reel upload error:", error);
    notify(getErrorMessage(error));
  } finally {
    if (button) { button.disabled = false; button.textContent = "Upload & Publish Reel"; }
  }
}

function instagramShortcode(value) {
  try {
    const url = new URL(value.trim());
    if (!/(^|\.)instagram\.com$/i.test(url.hostname)) return null;
    const match = url.pathname.match(/^\/(?:reel|p|tv)\/([A-Za-z0-9_-]+)/);
    return match ? match[1] : null;
  } catch { return null; }
}

function makeInstagramReelCard(item) {
  const mine = item.user_id === currentUser?.id;
  const shortcode = escapeHTML(item.shortcode);
  return `
    <article class="instagram-embed-card" data-instagram-card>
      <div class="instagram-embed-heading"><strong>Instagram Reel</strong>${mine ? `<button type="button" onclick="deleteInstagramReel('${escapeHTML(item.id)}')">Delete</button>` : ""}</div>
      <iframe src="https://www.instagram.com/reel/${shortcode}/embed/" title="Instagram Reel" loading="lazy" allowtransparency="true" allow="encrypted-media; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
      <a href="https://www.instagram.com/reel/${shortcode}/" target="_blank" rel="noopener noreferrer">Open on Instagram ↗</a>
    </article>`;
}

async function addInstagramReel() {
  if (!currentUser) return notify("पहले MASTI में Login करें।");
  const input = $("instagramReelUrl");
  const value = input?.value.trim() || "";
  const shortcode = instagramShortcode(value);
  if (!shortcode) return notify("सही Instagram Reel लिंक Paste करें।");
  try {
    const { error } = await supabaseClient.from("instagram_reels").insert({
      user_id: currentUser.id,
      shortcode,
      source_url: `https://www.instagram.com/reel/${shortcode}/`
    });
    if (error) throw error;
    input.value = "";
    notify("Instagram Reel MASTI में जोड़ दी गई।");
    await loadReels();
  } catch (error) {
    const message = getErrorMessage(error);
    notify(message.includes("instagram_reels") || message.includes("relation")
      ? "पहले Supabase में दिए गए instagram_reels_setup.sql को Run करें।"
      : message);
  }
}

async function deleteInstagramReel(id) {
  if (!currentUser || !confirm("इस Instagram Reel को MASTI से हटाएँ?")) return;
  try {
    const { error } = await supabaseClient.from("instagram_reels").delete().eq("id", id).eq("user_id", currentUser.id);
    if (error) throw error;
    await loadReels();
  } catch (error) { notify(getErrorMessage(error)); }
}

async function loadReels() {
  const container = $("reelsFeed");
  if (!container) return;
  stopReels();
  container.innerHTML = '<p class="reels-empty">Loading videos...</p>';
  try {
    const [posts, instagramResult] = await Promise.all([
      getPosts(),
      supabaseClient.from("instagram_reels").select("id,user_id,shortcode,created_at").order("created_at", { ascending: false })
    ]);
    if (instagramResult.error) throw instagramResult.error;
    const mastiReels = posts.filter(post => post.media_type === "video" && post.media_url)
      .map(post => ({ kind: "masti", created_at: post.created_at, html: makeReelCard(post) }));
    const instagramReels = (instagramResult.data || [])
      .map(item => ({ kind: "instagram", created_at: item.created_at, html: makeInstagramReelCard(item) }));
    const combined = [...mastiReels, ...instagramReels].sort((a,b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    if (!combined.length) {
      container.innerHTML = '<div class="reels-empty"><strong>No reels yet</strong><span>Create सेक्शन से वीडियो Upload करें या Instagram Reel का लिंक जोड़ें।</span></div>';
      return;
    }
    container.innerHTML = combined.map(item => item.html).join("");
    await loadLikeStates();
    setupReelPlayback();
  } catch (error) {
    container.innerHTML = `<p class="reels-empty">${escapeHTML(getErrorMessage(error))}<br><small>Supabase में instagram_reels_setup.sql Run करना न भूलें।</small></p>`;
  }
}

// =========================================
// PROFILE
// =========================================

let viewedProfileId = null;

async function loadProfile(userId = currentUser?.id) {
  if (!currentUser || !userId) return;
  viewedProfileId = userId;
  try {
    const { data: profile, error: profileError } = await supabaseClient
      .from("profiles").select("*").eq("id", userId).maybeSingle();
    if (profileError) throw profileError;
    if (!profile) throw new Error("Profile not found.");

    const isOwn = userId === currentUser.id;
    const username = usernameOf(profile);
    $("profileUsername").textContent = "@" + username;
    $("profileUserId").textContent = userId;
    const avatar = $("profileAvatar");
    if (profile.avatar_url) {
      avatar.innerHTML = `<img src="${escapeHTML(profile.avatar_url)}" alt="${escapeHTML(username)} profile picture">`;
    } else {
      avatar.textContent = username.slice(0,1).toUpperCase();
    }
    $("profileDisplayName").textContent = profile.full_name || username;
    $("profileBio").textContent = profile.bio || (isOwn ? "Add a bio to tell people about yourself." : "No bio added yet.");
    $("profileExtra").textContent = [profile.website, profile.location].filter(Boolean).join(" · ");
    const isPrivate = !!profile.is_private;
    const isApprovedFollower = followingIds.has(userId);
    const hasPendingRequest = pendingFollowIds.has(userId);
    window.currentProfileIsPrivate = isPrivate;
    $("profileActions").innerHTML = isOwn
      ? '<button type="button" onclick="editProfile()">Edit Profile</button><button type="button" class="secondary-action" onclick="loadFollowRequests()">Follow Requests</button>'
      : `<button type="button" onclick="toggleFollow('${escapeHTML(userId)}')">${isApprovedFollower ? "Following" : (hasPendingRequest ? "Requested" : (isPrivate ? "Request to Follow" : "Follow"))}</button><button type="button" class="message-profile-btn" onclick="openChat('${escapeHTML(userId)}')">✉ Message</button>`;
    $("editProfileBox").hidden = true;
    $("followListPanel").hidden = true;
    $("followRequestsPanel").hidden = true;
    $("profilePostsHeading").textContent = isOwn ? "My Posts" : "Posts";

    const [{ count: postsCount, error: e1 }, { count: followersCount, error: e2 }, { count: followingCount, error: e3 }] = await Promise.all([
      supabaseClient.from("posts").select("id", {count:"exact",head:true}).eq("user_id", userId),
      supabaseClient.from("user_follows").select("follower_id", {count:"exact",head:true}).eq("following_id", userId),
      supabaseClient.from("user_follows").select("following_id", {count:"exact",head:true}).eq("follower_id", userId)
    ]);
    if (e1 || e2 || e3) console.warn(e1 || e2 || e3);
    const canSeePosts = isOwn || !isPrivate || isApprovedFollower;
    $("myPostCount").textContent = canSeePosts ? (postsCount || 0) : "—";
    $("myFollowersCount").textContent = followersCount || 0;
    $("myFollowingCount").textContent = followingCount || 0;

    if (!canSeePosts) {
      $("myPosts").innerHTML = '<div class="private-profile-notice"><strong>🔒 This account is private</strong><p>Send a follow request and wait for approval to see photos and videos.</p></div>';
    } else {
      const { data: posts, error } = await supabaseClient.from("posts")
        .select("*, profiles:user_id(username)").eq("user_id", userId)
        .order("created_at", {ascending:false});
      if (error) throw error;
      const signedPosts = await signPostMedia(posts || []);
      $("myPosts").innerHTML = signedPosts.length ? signedPosts.map(makePostCard).join("") : `<p>${isOwn ? "You haven't posted anything yet." : "This user hasn't posted anything yet."}</p>`;
      await loadLikeStates();
    }
  } catch (error) {
    console.error("Profile error:", error);
    notify(getErrorMessage(error));
  }
}

function openUserProfile(userId) {
  showPage("profile", false);
  loadProfile(userId);
}

function editProfile() {
  if (!currentUser || viewedProfileId !== currentUser.id) return;
  $("editBioInput").value = $("profileBio").textContent.includes("Add a bio") ? "" : $("profileBio").textContent;
  $("privateAccountInput").checked = !!window.currentProfileIsPrivate;
  $("publicAccountInput").checked = !window.currentProfileIsPrivate;
  $("editProfileBox").hidden = false;
}

function cancelEditProfile() { $("editProfileBox").hidden = true; }

async function uploadProfilePicture() {
  if (!currentUser) return;
  const input = $("profilePictureInput");
  const file = input?.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    notify("Please choose an image file.");
    input.value = "";
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    notify("Image must be 5 MB or smaller.");
    input.value = "";
    return;
  }
  try {
    const extension = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    const filePath = `${currentUser.id}/${Date.now()}.${extension}`;
    const { error: uploadError } = await supabaseClient.storage
      .from("masti-avatars").upload(filePath, file, { upsert: true, contentType: file.type, cacheControl: "3600" });
    if (uploadError) throw uploadError;
    const { data } = supabaseClient.storage.from("masti-avatars").getPublicUrl(filePath);
    const { error: updateError } = await supabaseClient.from("profiles")
      .update({ avatar_url: data.publicUrl }).eq("id", currentUser.id);
    if (updateError) throw updateError;
    input.value = "";
    await loadProfile(currentUser.id);
    notify("Profile picture updated.");
  } catch (error) {
    console.error("Profile picture upload error:", error);
    notify(getErrorMessage(error) + " Make sure profile_picture_setup.sql has been run in Supabase.");
  }
}

async function saveProfileBio() {
  if (!currentUser) return;
  const bio = $("editBioInput").value.trim();
  const visibilityChoice = document.querySelector('input[name="accountVisibility"]:checked');
  if (!visibilityChoice) {
    notify("Please choose Public Account or Private Account.");
    return;
  }
  const selectedIsPrivate = visibilityChoice.value === "private";
  try {
    const { error } = await supabaseClient.from("profiles").update({bio, is_private: selectedIsPrivate}).eq("id", currentUser.id);
    if (error) throw error;
    $("editProfileBox").hidden = true;
    await loadProfile(currentUser.id);
    notify(selectedIsPrivate ? "Private Account enabled. Only approved followers can see your posts and stories." : "Public Account enabled. Everyone can see your posts and stories.");
  } catch (error) {
    notify(getErrorMessage(error) + " Make sure profile_bio_setup.sql has been run in Supabase.");
  }
}

async function loadFollowList(kind) {
  const userId = viewedProfileId || currentUser?.id;
  if (!userId) return;
  const panel = $("followListPanel"), list = $("followListItems");
  panel.hidden = false;
  $("followListTitle").textContent = kind === "followers" ? "Followers" : "Following";
  list.innerHTML = "<p>Loading...</p>";
  try {
    const column = kind === "followers" ? "follower_id" : "following_id";
    const { data: links, error } = await supabaseClient.from("user_follows").select(column).eq(kind === "followers" ? "following_id" : "follower_id", userId);
    if (error) throw error;
    const ids = (links || []).map(row => row[column]).filter(Boolean);
    if (!ids.length) { list.innerHTML = `<p>No ${kind} yet.</p>`; return; }
    const { data: users, error: userError } = await supabaseClient.from("profiles").select("id,username").in("id", ids);
    if (userError) throw userError;
    const byId = new Map((users || []).map(user => [user.id,user]));
    list.innerHTML = ids.map(id => {
      const user = byId.get(id);
      const name = user?.username || "Masti User";
      return `<div class="follow-user-row"><button type="button" class="follow-user-open" onclick="openUserProfile('${escapeHTML(id)}')"><span class="follow-user-avatar">${escapeHTML(name.slice(0,1).toUpperCase())}</span><span><strong>@${escapeHTML(name)}</strong><small>ID: ${escapeHTML(id)}</small></span></button>${id === currentUser.id ? '<em>You</em>' : `<div class="follow-row-actions"><button type="button" class="follow-user-action" onclick="toggleFollow('${escapeHTML(id)}')">${followingIds.has(id) ? "Following" : "Follow"}</button><button type="button" class="follow-message-action" onclick="openChat('${escapeHTML(id)}')">Message</button></div>`}</div>`;
    }).join("");
  } catch (error) { list.textContent = getErrorMessage(error); }
}

function closeFollowList() { $("followListPanel").hidden = true; }

// =========================================
// SEARCH
// =========================================

async function searchUsers() {
  const query = $("searchInput")?.value.trim();

  if (!query) {
    await loadExplore();
    return;
  }

  try {
    const { data, error } = await supabaseClient
      .from("profiles")
      .select("*")
      .ilike("username", "%" + query + "%")
      .limit(30);

    if (error) throw error;

    const container = $("exploreFeed");
    if (!container) return;

    container.innerHTML = (data || []).map(user => `
      <div class="user-result">
        <strong>${escapeHTML(user.username)}</strong>

        ${user.id !== currentUser.id ? `
          <button onclick="toggleFollow('${user.id}')">
            ${followingIds.has(user.id) ? "Following" : "Follow"}
          </button>
        ` : "<span>You</span>"}
      </div>
    `).join("");

  } catch (error) {
    notify(getErrorMessage(error));
  }
}

// =========================================
// STORIES
// =========================================

async function createStory(inputId = "storyFile") {
  const storyInput = $(inputId);
  const file = storyInput?.files?.[0];

  if (!file || !currentUser) {
    return notify("Please select a story.");
  }

  if (!file.type.startsWith("image/") &&
      !file.type.startsWith("video/")) {
    return notify("Choose an image or video.");
  }

  if (file.size > 30 * 1024 * 1024) {
    return notify("Story must be under 30 MB.");
  }

  try {
    const extension = file.name.split(".").pop();

    const path =
      currentUser.id + "/" +
      Date.now() + "." + extension;

    const { error: uploadError } =
      await supabaseClient.storage
        .from("masti-stories")
        .upload(path, file);

    if (uploadError) throw uploadError;

    const { data: urlData } =
      supabaseClient.storage
        .from("masti-stories")
        .getPublicUrl(path);

    const { error } = await supabaseClient
      .from("user_stories")
      .insert({
        user_id: currentUser.id,
        media_url: urlData.publicUrl,
        media_type: file.type.startsWith("video/")
          ? "video"
          : "image",
        expires_at: new Date(
          Date.now() + 24 * 60 * 60 * 1000
          ).toISOString()
      });

    if (error) throw error;

    if (storyInput) storyInput.value = "";

    notify("Story uploaded successfully!");

    await loadStories();

  } catch (error) {
    notify(getErrorMessage(error));
  }
}

async function signStoryMedia(stories) {
  const result = [];
  for (const story of (stories || [])) {
    const copy = { ...story };
    const url = copy.media_url || "";
    const marker = "/storage/v1/object/public/masti-stories/";
    const privateMarker = "/storage/v1/object/sign/masti-stories/";
    let objectPath = "";
    if (url.includes(marker)) objectPath = decodeURIComponent(url.split(marker)[1].split("?")[0]);
    else if (url.includes(privateMarker)) objectPath = decodeURIComponent(url.split(privateMarker)[1].split("?")[0]);
    if (objectPath) {
      const { data, error } = await supabaseClient.storage
        .from("masti-stories").createSignedUrl(objectPath, 3600);
      if (!error && data?.signedUrl) copy.media_url = data.signedUrl;
    }
    result.push(copy);
  }
  return result;
}

async function loadStories() {
  if (!currentUser) return;
  const container = $("storyList");
  if (!container) return;

  container.innerHTML = '<p class="story-loading">Loading stories...</p>';

  try {
    const { data, error } = await supabaseClient
      .from("user_stories")
      .select("*, profiles:user_id(username)")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: true });

    if (error) throw error;
    // RLS limits this list to own stories, public accounts, and approved followers.
    currentStories = await signStoryMedia(data || []);

    // Own story appears first; each account gets one circle.
    const grouped = new Map();
    currentStories.forEach((story, index) => {
      const key = story.user_id;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push({ story, index });
    });
    const groups = [...grouped.entries()].sort((a, b) => {
      if (a[0] === currentUser.id) return -1;
      if (b[0] === currentUser.id) return 1;
      return new Date(b[1][b[1].length - 1].story.created_at) -
             new Date(a[1][a[1].length - 1].story.created_at);
    });

    const own = groups.find(([id]) => id === currentUser.id);
    const ownButton = own
      ? `<button class="story-item" onclick="openStory(${own[1][0].index})">
           <span class="story-circle story-own">${escapeHTML(usernameOf(own[1][0].story.profiles).charAt(0).toUpperCase())}</span>
           <small>Your story</small>
         </button>`
      : `<button class="story-item" type="button" onclick="document.getElementById('storyFile')?.click()">
           <span class="story-circle add-story">＋</span><small>Your story</small>
         </button>`;

    const others = groups.filter(([id]) => id !== currentUser.id).map(([id, items]) => {
      const story = items[0].story;
      const username = usernameOf(story.profiles);
      return `<button class="story-item" onclick="openStory(${items[0].index})">
        <span class="story-circle">${escapeHTML(username.charAt(0).toUpperCase())}</span>
        <small>${escapeHTML(username)}</small>
      </button>`;
    }).join("");

    container.innerHTML = ownButton + others || ownButton;
  } catch (error) {
    console.error("Stories error:", error);
    container.innerHTML = `<p class="story-error">Stories load nahi hui: ${escapeHTML(getErrorMessage(error))}</p>`;
  }
}

// =========================================
// STORY VIEWER
// =========================================
function openStory(index) {
  if (!currentStories[index]) return;
  storyIndex = index;
  let modal = $("mastiStoryViewer");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "mastiStoryViewer";
    document.body.appendChild(modal);
  }
  renderStory();
}

function renderStory() {
  const modal = $("mastiStoryViewer");
  const story = currentStories[storyIndex];
  if (!modal || !story) return;

  const username = usernameOf(story.profiles);
  const isMine = story.user_id === currentUser?.id;
  const media = story.media_type === "video"
    ? `<video src="${escapeHTML(story.media_url)}" autoplay controls playsinline></video>`
    : `<img src="${escapeHTML(story.media_url)}" alt="Story">`;
  const created = story.created_at ? new Date(story.created_at).toLocaleString() : "";

  modal.innerHTML = `
    <div class="story-viewer-inner">
      <div class="story-viewer-top">
        <div><strong>${escapeHTML(username)}</strong><small>${escapeHTML(created)}</small></div>
        <button class="story-close" onclick="closeStory()" aria-label="Close">✕</button>
      </div>
      <div class="story-viewer-media">${media}</div>
      <div class="story-viewer-actions">
        <button onclick="previousStory()" ${storyIndex === 0 ? "disabled" : ""}>‹ Previous</button>
        ${isMine ? `<button class="story-delete" onclick="deleteStory('${String(story.id).replace(/'/g, "\\'")}')">Delete story</button>` : ""}
        <button onclick="nextStory()">Next ›</button>
      </div>
      <div class="story-progress"><span style="width:${Math.round((storyIndex + 1) / currentStories.length * 100)}%"></span></div>
    </div>`;
}

function nextStory() {
  if (storyIndex < currentStories.length - 1) {
    storyIndex++;
    renderStory();
  } else closeStory();
}

function previousStory() {
  if (storyIndex > 0) {
    storyIndex--;
    renderStory();
  }
}

async function deleteStory(id) {
  if (!currentUser || !confirm("Delete this story?")) return;
  try {
    const { error } = await supabaseClient
      .from("user_stories")
      .delete()
      .eq("id", id)
      .eq("user_id", currentUser.id);
    if (error) throw error;
    closeStory();
    await loadStories();
    notify("Story deleted.");
  } catch (error) {
    notify(getErrorMessage(error));
  }
}

function closeStory() {
  const modal = $("mastiStoryViewer");
  if (modal) {
    modal.querySelectorAll("video").forEach(v => v.pause());
    modal.remove();
  }
}

// =========================================
// REFRESH CURRENT PAGE
// =========================================

async function refreshCurrentPage() {
  const visiblePage = [
    "home",
    "create",
    "explore",
    "reels",
    "profile",
    "messages",
    "notifications"
  ].find(page => {
    const element = $(page + "Page");
    return element && !element.hidden;
  });
  if (visiblePage === "home") await loadPosts();
  if (visiblePage === "explore") await loadExplore();
  if (visiblePage === "reels") await loadReels();
  if (visiblePage === "profile") await loadProfile(viewedProfileId || currentUser?.id);
}

// =========================================
// MAKE FUNCTIONS AVAILABLE TO HTML
// =========================================

Object.assign(window, {
  login,
  signIn,
  logout,
  showPage,
  loadReels,
  addInstagramReel,
  uploadMastiReel,
  deleteInstagramReel,
  toggleReelMute,
  toggleReelPlayback,
  initializeApp,
  createPost,
  deletePost,
  toggleLike,
  toggleComments,
  addComment,
  sharePost,
  toggleFollow,
  searchUsers,
  searchExploreUsers,
  openUserProfile,
  editProfile,
  uploadProfilePicture,
  saveProfileBio,
  cancelEditProfile,
  loadFollowList,
  closeFollowList,
  loadFollowRequests,
  closeFollowRequests,
  acceptFollowRequest,
  rejectFollowRequest,
  openChat,
  loadChatMessages,
  sendMessage,
  openExploreVideo,
  closeExploreVideo,
  createStory,
  openStory,
  nextStory,
  previousStory,
  closeStory,
  deleteStory
});
// =========================================
// START APPLICATION
// =========================================

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    document.querySelectorAll("#reelsFeed video").forEach(video => video.pause());
  } else if (!$("reelsPage")?.hidden) {
    setupReelPlayback();
  }
});

document.addEventListener("DOMContentLoaded", () => {
  console.log("MASTI JavaScript loaded successfully.");

  $("searchInput")?.addEventListener("input", () => {
    if (!$("explorePage")?.hidden) {
      const exploreInput = $("exploreSearchInput");
      if (exploreInput) {
        exploreInput.value = $("searchInput").value;
        searchExploreUsers();
      }
    }
  });

  checkSession();
});

console.log("MASTI script loaded.");
