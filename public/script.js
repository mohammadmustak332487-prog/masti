
// ==========================================
// MASTI - SOCIAL MEDIA PLATFORM
// Complete Supabase Frontend Script
// ==========================================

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

// ==========================================
// HELPERS
// ==========================================

const $ = (id) => document.getElementById(id);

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

function formatDate(date) {
  return new Date(date).toLocaleString();
}

function usernameOf(user) {
  return user?.username || "Masti User";
}

// ==========================================
// AUTHENTICATION
// ==========================================

// CREATE ACCOUNT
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

  const { data, error } =
    await supabaseClient.auth.signUp({
      email,
      password,
      options: {
        data: { username }
      }
    });

  if (error) return notify(error.message);

  if (!data.session) {
    return notify(
      "Account created. Please verify your email, then login."
    );
  }

  currentUser = data.user;

  await ensureProfile(username);
  await initializeApp();

  notify("Welcome to MASTI!");
}

// SIGN IN
async function signIn() {
  const email = $("email")?.value.trim();
  const password = $("password")?.value;

  if (!email || !password) {
    return notify("Enter email and password.");
  }

  const { data, error } =
    await supabaseClient.auth.signInWithPassword({
      email,
      password
    });

  if (error) return notify(error.message);

  currentUser = data.user;

  await ensureProfile();
  await initializeApp();
}

// CREATE PROFILE
async function ensureProfile(username = "") {
  if (!currentUser) return;

  const { data: existing } = await supabaseClient
    .from("profiles")
    .select("*")
    .eq("id", currentUser.id)
    .maybeSingle();

  if (!existing) {
    const name =
      username ||
      currentUser.user_metadata?.username ||
      currentUser.email?.split("@")[0] ||
      "mastiuser";

    const { error } = await supabaseClient
      .from("profiles")
      .insert({
        id: currentUser.id,
        username: name
      });

    if (error) console.error(error);
  }
}

// LOGOUT
async function logout() {
  await supabaseClient.auth.signOut();

  currentUser = null;
  currentPosts = [];
  followingIds.clear();

  location.reload();
}

// ==========================================
// APP INITIALIZATION
// ==========================================

async function initializeApp() {
  if (!currentUser) return;

  $("authSection")?.classList.add("hidden");
  $("appSection")?.classList.remove("hidden");

  await loadFollowingIds();
  await loadStories();
  await loadPosts();
  await loadProfile();
}

// CHECK EXISTING SESSION
async function checkSession() {
  const { data } = await supabaseClient.auth.getSession();

  if (data.session) {
    currentUser = data.session.user;

    await ensureProfile();
    await initializeApp();
  }
}

document.addEventListener("DOMContentLoaded", checkSession);

// ==========================================
// NAVIGATION
// ==========================================

async function showPage(page) {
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
    $(id)?.classList.add("hidden");
  });

  $(page + "Page")?.classList.remove("hidden");

  if (page === "home") {
    await loadStories();
    await loadPosts();
  }

  if (page === "explore") await loadExplore();
  if (page === "reels") await loadReels();
  if (page === "profile") await loadProfile();
}

// ==========================================
// FOLLOW SYSTEM
// ==========================================

async function loadFollowingIds() {
  if (!currentUser) return;

  followingIds.clear();

  const { data, error } = await supabaseClient
    .from("user_follows")
    .select("following_id")
    .eq("follower_id", currentUser.id);

  if (error) {
    console.error(error);
    return;
  }

  (data || []).forEach(row => {
    followingIds.add(row.following_id);
  });
}

async function toggleFollow(userId) {
  if (!currentUser || userId === currentUser.id) return;

  if (followingIds.has(userId)) {
    const { error } = await supabaseClient
      .from("user_follows")
      .delete()
      .eq("follower_id", currentUser.id)
      .eq("following_id", userId);

    if (error) return notify(error.message);

    followingIds.delete(userId);
  } else {
    const { error } = await supabaseClient
      .from("user_follows")
      .insert({
        follower_id: currentUser.id,
        following_id: userId
      });

    if (error) return notify(error.message);

    followingIds.add(userId);
  }

  await loadPosts();
  await loadExplore();
  await loadProfile();
}

// ==========================================
// CREATE POST
// ==========================================

async function createPost() {
  if (!currentUser) return;

  const caption = $("postText")?.value.trim();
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
        caption: caption || "",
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
    notify(error.message);
  } finally {
    if (button) button.disabled = false;
  }
}

// ==========================================
// FETCH POSTS
// ==========================================

async function getPosts() {
  const { data, error } = await supabaseClient
    .from("posts")
    .select(`
      *,
      profiles:user_id (
        username
      )
    `)
    .order("created_at", { ascending: false });

  if (error) {
    console.error(error);
    return [];
  }

  return data || [];
}

// ==========================================
// POST CARD
// ==========================================

function makePostCard(post) {
  const username = usernameOf(post.profiles);
  const isMine = post.user_id === currentUser?.id;
  const isFollowing = followingIds.has(post.user_id);

  const media = post.media_type === "video"
    ? `<video src="${escapeHTML(post.media_url)}"
         controls playsinline class="post-media"></video>`
    : `<img src="${escapeHTML(post.media_url)}"
         class="post-media" loading="lazy">`;

  const followButton = !isMine
    ? `<button onclick="toggleFollow('${post.user_id}')">
         ${isFollowing ? "Following" : "Follow"}
       </button>`
    : "";

  return `
    <article class="post-card" id="post-${post.id}">

      <div class="post-header">
        <strong>${escapeHTML(username)}</strong>
        ${followButton}
        ${isMine
          ? `<button onclick="deletePost('${post.id}')">Delete</button>`
          : ""}
      </div>

      ${media}

      <div class="post-content">

        <div class="post-actions">
          <button onclick="toggleLike('${post.id}')">
            ❤️ Like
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

        <small>${formatDate(post.created_at)}</small>

      </div>
    </article>
  `;
}

// ==========================================
// LOAD HOME FEED
// ==========================================

async function loadPosts() {
  if (!currentUser) return;

  currentPosts = await getPosts();

  const feed = $("feed");

  if (!feed) return;

  if (!currentPosts.length) {
    feed.innerHTML = "<p>No posts yet. Be the first to post!</p>";
    return;
  }

  feed.innerHTML = currentPosts
    .map(makePostCard)
    .join("");

  await loadLikeStates();
}

// ==========================================
// DELETE POST
// ==========================================

async function deletePost(postId) {
  if (!confirm("Are you sure you want to delete this post?")) {
    return;
  }

  const { error } = await supabaseClient
    .from("posts")
    .delete()
    .eq("id", postId)
    .eq("user_id", currentUser.id);

  if (error) return notify(error.message);

  notify("Post deleted.");

  await loadPosts();
  await loadProfile();
}

// ==========================================
// LIKE SYSTEM
// ==========================================

async function toggleLike(postId) {
  const { data: existing, error: findError } =
    await supabaseClient
      .from("likes")
      .select("id")
      .eq("post_id", postId)
      .eq("user_id", currentUser.id)
      .maybeSingle();

  if (findError) return notify(findError.message);

  if (existing) {
    const { error } = await supabaseClient
      .from("likes")
      .delete()
      .eq("id", existing.id);

    if (error) return notify(error.message);
  } else {
    const { error } = await supabaseClient
      .from("likes")
      .insert({
        post_id: postId,
        user_id: currentUser.id
      });

    if (error) return notify(error.message);
  }

  await loadLikeStates();
}

async function loadLikeStates() {
  if (!currentUser) return;

  const { data, error } = await supabaseClient
    .from("likes")
    .select("post_id")
    .eq("user_id", currentUser.id);

  if (error) return;

  const liked = new Set(
    (data || []).map(item => item.post_id)
  );

  document.querySelectorAll(".post-card").forEach(card => {
    const postId = card.id.replace("post-", "");
    const button = card.querySelector(".post-actions button");

    if (button) {
      button.innerHTML = liked.has(postId)
        ? "❤️ Liked"
        : "🤍 Like";
    }
  });
}

// ==========================================
// COMMENTS
// ==========================================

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
    list.innerHTML = "Unable to load comments.";
    return;
  }

  list.innerHTML = (data || []).map(comment => `
    <p>
      <strong>
        ${escapeHTML(usernameOf(comment.profiles))}
      </strong>
      ${escapeHTML(comment.content || comment.comment || "")}
    </p>
  `).join("");
}

async function addComment(postId) {
  const input = $("comment-input-" + postId);
  const content = input?.value.trim();

  if (!content) return;

  const { error } = await supabaseClient
    .from("comments")
    .insert({
      post_id: postId,
      user_id: currentUser.id,
      content
    });

  if (error) return notify(error.message);

  input.value = "";
  await loadComments(postId);
}

// ==========================================
// SHARE POST
// ==========================================

async function sharePost(postId) {
  const link = location.origin +
    location.pathname + "?post=" + postId;

  if (navigator.share) {
    try {
      await navigator.share({
        title: "MASTI Post",
        text: "Check out this post on MASTI!",
        url: link
      });
    } catch (error) {
      if (error.name !== "AbortError") {
        console.error(error);
      }
    }
  } else if (navigator.clipboard) {
    await navigator.clipboard.writeText(link);
    notify("Post link copied!");
  } else {
    prompt("Copy post link:", link);
  }
}

// ==========================================
// EXPLORE
// ==========================================

async function loadExplore() {
  const container = $("exploreFeed");

  if (!container) return;

  const posts = await getPosts();

  container.innerHTML = posts
    .map(makePostCard)
    .join("");
}

// ==========================================
// REELS
// ==========================================

async function loadReels() {
  const container = $("reelsFeed");

  if (!container) return;

  const posts = await getPosts();

  const reels = posts.filter(post =>
    post.media_type === "video"
  );

  container.innerHTML = reels.length
    ? reels.map(makePostCard).join("")
    : "<p>No reels available yet.</p>";
}

// ==========================================
// PROFILE
// ==========================================

async function loadProfile() {
  if (!currentUser) return;

  const { data: profile } = await supabaseClient
    .from("profiles")
    .select("username")
    .eq("id", currentUser.id)
    .maybeSingle();

  if ($("profileUsername")) {
    $("profileUsername").textContent =
      usernameOf(profile);
  }

  const { count: postsCount } = await supabaseClient
    .from("posts")
    .select("*", { count: "exact", head: true })
    .eq("user_id", currentUser.id);

  const { count: followersCount } = await supabaseClient
    .from("user_follows")
    .select("*", { count: "exact", head: true })
    .eq("following_id", currentUser.id);

  const { count: followingCount } = await supabaseClient
    .from("user_follows")
    .select("*", { count: "exact", head: true })
    .eq("follower_id", currentUser.id);

  if ($("myPostCount")) {
    $("myPostCount").textContent = postsCount || 0;
  }

  if ($("myFollowersCount")) {
    $("myFollowersCount").textContent = followersCount || 0;
  }

  if ($("myFollowingCount")) {
    $("myFollowingCount").textContent = followingCount || 0;
  }

  const { data: posts } = await supabaseClient
    .from("posts")
    .select(`
      *,
      profiles:user_id(username)
    `)
    .eq("user_id", currentUser.id)
    .order("created_at", { ascending: false });

  if ($("myPosts")) {
    $("myPosts").innerHTML = (posts || [])
      .map(makePostCard)
      .join("");
  }
}

// ==========================================
// SEARCH
// ==========================================

async function searchUsers() {
  const query = $("searchInput")?.value.trim();

  if (!query) return loadExplore();

  const { data, error } = await supabaseClient
    .from("profiles")
    .select("*")
    .ilike("username", "%" + query + "%")
    .limit(30);

  if (error) return notify(error.message);

  const container = $("exploreFeed");

  if (!container) return;

  container.innerHTML = (data || []).map(user => `
    <div class="user-result">
      <strong>${escapeHTML(user.username)}</strong>

      ${user.id !== currentUser.id
        ? `<button onclick="toggleFollow('${user.id}')">
            ${followingIds.has(user.id)
              ? "Following"
              : "Follow"}
           </button>`
        : "<span>You</span>"}
    </div>
  `).join("");
}

// ==========================================
// STORIES
// ==========================================

async function createStory() {
  const file = $("storyFile")?.files?.[0];

  if (!file || !currentUser) {
    return notify("Select a story first.");
  }

  if (!file.type.startsWith("image/") &&
      !file.type.startsWith("video/")) {
    return notify("Choose an image or video.");
  }

  if (file.size > 30 * 1024 * 1024) {
    return notify("Story must be under 30 MB.");
  }

  const extension = file.name.split(".").pop();

  const path =
    currentUser.id + "/" +
    Date.now() + "." + extension;

  const { error: uploadError } =
    await supabaseClient.storage
      .from("masti-stories")
      .upload(path, file);

  if (uploadError) return notify(uploadError.message);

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

  if (error) return notify(error.message);

  $("storyFile").value = "";

  notify("Story uploaded!");

  await loadStories();
}

// LOAD STORIES
async function loadStories() {
  if (!currentUser) return;

  const container = $("storyList");

  if (!container) return;

  const { data, error } = await supabaseClient
    .from("user_stories")
    .select(`
      *,
      profiles:user_id(username)
    `)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });

  if (error) {
    console.error(error);
    return;
  }

  currentStories = data || [];

  container.innerHTML = currentStories.length
    ? currentStories.map((story, index) => `
        <button class="story-item"
          onclick="openStory(${index})">
          <span class="story-circle">
            ${escapeHTML(
              usernameOf(story.profiles).slice(0, 1).toUpperCase()
            )}
          </span>
          <small>
            ${escapeHTML(usernameOf(story.profiles))}
          </small>
        </button>
      `).join("")
    : "<p>No stories yet.</p>";
}

// OPEN STORY
function openStory(index) {
  storyIndex = index;

  if (!currentStories.length) return;

  let modal = $("mastiStoryViewer");

  if (!modal) {
    modal = document.createElement("div");
    modal.id = "mastiStoryViewer";

    modal.style.cssText = `
      position:fixed;
      inset:0;
      z-index:99999;
      background:#000;
      display:flex;
      align-items:center;
      justify-content:center;
      color:white;
    `;

    document.body.appendChild(modal);
  }

  render
  alert("MASTI JavaScript Working!");
