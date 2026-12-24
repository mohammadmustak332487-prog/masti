
// ========================================
// MASTI - INSTAGRAM STYLE SOCIAL APP
// ========================================

const SUPABASE_URL = "https://zlgyrmtheipqymldawur.supabase.co";
const SUPABASE_KEY = "sb_publishable_Psf4o3l6DtKoSdH6DKROUA_9M_Nqc8r";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

let currentUser = null;
let currentPosts = [];

const authSection = document.getElementById("authSection");
const appSection = document.getElementById("appSection");
const feed = document.getElementById("feed");


// ========================================
// AUTH MESSAGES
// ========================================

function showMessage(message) {
  const element = document.getElementById("authMessage");
  if (element) element.textContent = message;
}


// ========================================
// USER PROFILE
// ========================================

async function ensureProfile(user) {
  const username =
    user.user_metadata?.username ||
    user.user_metadata?.full_name ||
    user.email?.split("@")[0] ||
    "MASTI User";

  const { error } = await supabaseClient
    .from("profiles")
    .upsert(
      { id: user.id, username },
      { onConflict: "id", ignoreDuplicates: true }
    );

  if (error) console.error("Profile:", error.message);
}


// ========================================
// CREATE ACCOUNT
// ========================================

async function login() {
  const username = document.getElementById("username").value.trim();
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  if (!username || !email || !password) {
    showMessage("Please fill all fields.");
    return;
  }

  if (password.length < 6) {
    showMessage("Password must be at least 6 characters.");
    return;
  }

  showMessage("Creating account...");

  try {
    const { data, error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: {
        data: {
          username,
          full_name: username
        }
      }
    });

    if (error) throw error;

    if (data.session) {
      currentUser = data.user;
      await ensureProfile(currentUser);
      showApp();
    } else {
      showMessage("Account created! Verify your email, then login.");
    }
  } catch (error) {
    showMessage("Signup failed: " + error.message);
  }
}


// ========================================
// LOGIN
// ========================================

async function signIn() {
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  if (!email || !password) {
    showMessage("Enter email and password.");
    return;
  }

  showMessage("Logging in...");

  try {
    const { data, error } = await supabaseClient.auth
      .signInWithPassword({ email, password });

    if (error) throw error;

    currentUser = data.user;
    await ensureProfile(currentUser);
    showApp();
  } catch (error) {
    showMessage("Login failed: " + error.message);
  }
}


// ========================================
// LOGOUT
// ========================================

async function logout() {
  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    alert(error.message);
    return;
  }

  currentUser = null;
  location.reload();
}


// ========================================
// SHOW APP
// ========================================

function showApp() {
  authSection.hidden = true;
  appSection.hidden = false;

  showPage("home");
}


// ========================================
// PAGE NAVIGATION
// ========================================

function showPage(page) {
  const pages = [
    "home",
    "create",
    "explore",
    "reels",
    "profile",
    "messages",
    "notifications"
  ];

  pages.forEach(name => {
    const element = document.getElementById(name + "Page");
    if (element) element.hidden = name !== page;
  });

  if (page === "home") loadPosts();
  if (page === "explore") loadExplore();
  if (page === "reels") loadReels();
  if (page === "profile") loadProfile();
}


// ========================================
// CREATE POST
// ========================================

async function createPost() {
  if (!currentUser) return alert("Please login first.");

  const caption = document.getElementById("postText").value.trim();
  const fileInput = document.getElementById("postImage");
  const file = fileInput.files[0];

  if (!caption && !file) {
    return alert("Write something or select media.");
  }

  let mediaUrl = null;
  let mediaType = null;
  let filePath = null;

  const button = document.querySelector("#createPage .primary-btn");

  if (button) {
    button.disabled = true;
    button.textContent = "Uploading...";
  }

  try {
    if (file) {
      const allowed = [
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif",
        "video/mp4",
        "video/webm",
        "video/quicktime"
      ];

      if (!allowed.includes(file.type)) {
        throw new Error("Unsupported media format.");
      }

      if (file.size > 50 * 1024 * 1024) {
        throw new Error("Maximum file size is 50 MB.");
      }

      mediaType = file.type.startsWith("video/") ? "video" : "image";

      const extension = file.name.split(".").pop().toLowerCase();

      filePath =
        currentUser.id + "/" +
        Date.now() + "-" +
        Math.random().toString(36).slice(2) +
        "." + extension;

      const { error: uploadError } = await supabaseClient.storage
        .from("masti-posts")
        .upload(filePath, file, {
          cacheControl: "3600",
          upsert: false,
          contentType: file.type
        });

      if (uploadError) throw uploadError;

      const { data } = supabaseClient.storage
        .from("masti-posts")
        .getPublicUrl(filePath);

      mediaUrl = data.publicUrl;
    }

    const { error } = await supabaseClient
      .from("posts")
      .insert({
        user_id: currentUser.id,
        caption,
        media_url: mediaUrl,
        media_type: mediaType
      });

    if (error) throw error;

    document.getElementById("postText").value = "";
    fileInput.value = "";

    alert("Post shared successfully!");
    showPage("home");

  } catch (error) {
    if (filePath) {
      await supabaseClient.storage
        .from("masti-posts")
        .remove([filePath]);
    }

    alert("Post failed: " + error.message);
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "Share Post";
    }
  }
}


// ========================================
// DELETE POST
// ========================================

async function deletePost(postId, mediaUrl) {
  if (!confirm("Delete this post permanently?")) return;

  try {
    const { data, error } = await supabaseClient
      .from("posts")
      .delete()
      .eq("id", postId)
      .eq("user_id", currentUser.id)
      .select("id");

    if (error) throw error;

    if (!data || data.length === 0) {
      return alert("You can delete only your own posts.");
    }

    if (mediaUrl) {
      try {
        const url = new URL(mediaUrl);
        const marker = "/storage/v1/object/public/masti-posts/";
        const index = url.pathname.indexOf(marker);

        if (index !== -1) {
          const path = decodeURIComponent(
            url.pathname.substring(index + marker.length)
          );

          await supabaseClient.storage
            .from("masti-posts")
            .remove([path]);
        }
      } catch (error) {
        console.error("Media cleanup:", error);
      }
    }

    alert("Post deleted.");
    loadPosts();

  } catch (error) {
    alert("Delete failed: " + error.message);
  }
}


// ========================================
// CREATE POST CARD
// ========================================

function makePostCard(post, username) {
  const card = document.createElement("article");
  card.className = "post";

  const heading = document.createElement("h3");
heading.textContent = "◉ @" + username;
card.appendChild(heading);

if (post.user_id !== currentUser.id) {
  const followButton = document.createElement("button");
  followButton.className = "follow-btn";

  const isFollowing = followingIds.has(post.user_id);
  followButton.textContent = isFollowing
    ? "✓ Following"
    : "＋ Follow";

  if (isFollowing) followButton.classList.add("following");

  followButton.onclick = () => {
    toggleFollow(post.user_id, followButton);
  };

  card.appendChild(followButton);
}
  if (post.caption) {
    const caption = document.createElement("p");
    caption.textContent = post.caption;
    card.appendChild(caption);
  }

  if (post.media_url) {
    const media = document.createElement(
      post.media_type === "video" ? "video" : "img"
    );

    media.src = post.media_url;
    media.style.width = "100%";
    media.style.maxHeight = "550px";
    media.style.objectFit = "contain";
    media.style.borderRadius = "12px";

    if (post.media_type === "video") {
      media.controls = true;
      media.playsInline = true;
    } else {
      media.loading = "lazy";
      media.alt = "MASTI post";
    }

    card.appendChild(media);
  }

  const actions = document.createElement("div");
  actions.className = "post-actions";

  const likeButton = document.createElement("button");
  likeButton.textContent = "♡ Like";
  likeButton.onclick = () => toggleLike(post.id, likeButton);

  const commentButton = document.createElement("button");
  commentButton.textContent = "💬 Comment";
  commentButton.onclick = () => addComment(post.id, card);

  const shareButton = document.createElement("button");
  shareButton.textContent = "↗ Share";
  shareButton.onclick = () => sharePost(post);

  actions.append(likeButton, commentButton, shareButton);
  card.appendChild(actions);

  const date = document.createElement("small");
  date.textContent = post.created_at
    ? new Date(post.created_at).toLocaleString()
    : "";

  card.appendChild(date);

  if (post.user_id === currentUser.id) {
    const deleteButton = document.createElement("button");
    deleteButton.textContent = "🗑 Delete Post";
    deleteButton.className = "delete-post";
    deleteButton.onclick = () => deletePost(post.id, post.media_url);
    card.appendChild(deleteButton);
  }

  return card;
}


// ========================================
// LOAD HOME FEED
// ========================================

async function getPosts() {
  const { data, error } = await supabaseClient
    .from("posts")
    .select("id,user_id,caption,media_url,media_type,created_at")
    .order("created_at", { ascending: false });

  if (error) throw error;

  const userIds = [...new Set((data || []).map(p => p.user_id))];
  const profileMap = {};

  if (userIds.length) {
    const { data: profiles } = await supabaseClient
      .from("profiles")
      .select("id,username")
      .in("id", userIds);

    (profiles || []).forEach(profile => {
      profileMap[profile.id] = profile.username;
    });
  }

  return (data || []).map(post => ({
    ...post,
    username: profileMap[post.user_id] || "MASTI User"
  }));
}

async function loadPosts() {
  if (!currentUser || !feed) return;

  feed.innerHTML = "<p>Loading posts...</p>";

  try {
    currentPosts = await getPosts();
    feed.innerHTML = "";

    if (!currentPosts.length) {
      feed.textContent = "No posts yet. Be the first to share!";
      return;
    }

    currentPosts.forEach(post => {
      feed.appendChild(makePostCard(post, post.username));
    });
  } catch (error) {
    feed.textContent = "Could not load posts: " + error.message;
  }
}


// ========================================
// LIKE / UNLIKE
// ========================================

async function toggleLike(postId, button) {
  try {
    const { data: existing, error: findError } = await supabaseClient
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
      button.textContent = "♡ Like";
    } else {
      const { error } = await supabaseClient
        .from("likes")
        .insert({
          post_id: postId,
          user_id: currentUser.id
        });

      if (error) throw error;
      button.textContent = "♥ Liked";
    }
  } catch (error) {
    alert("Like failed: " + error.message);
  }
}


// ========================================
// COMMENTS
// ========================================

async function addComment(postId, card) {
  const content = prompt("Write your comment:");

  if (!content || !content.trim()) return;

  try {
    const { error } = await supabaseClient
      .from("comments")
      .insert({
        post_id: postId,
        user_id: currentUser.id,
        content: content.trim()
      });

    if (error) throw error;

    alert("Comment added!");
    await loadComments(postId, card);

  } catch (error) {
    alert("Comment failed: " + error.message);
  }
}

async function loadComments(postId, card) {
  try {
    const { data, error } = await supabaseClient
      .from("comments")
      .select("content,user_id,created_at")
      .eq("post_id", postId)
      .order("created_at", { ascending: true });

    if (error) throw error;

    let area = card.querySelector(".comments-area");

    if (!area) {
      area = document.createElement("div");
      area.className = "comments-area";
      card.appendChild(area);
    }

    area.innerHTML = "";

    (data || []).forEach(comment => {
      const line = document.createElement("p");
      line.textContent = comment.content;
      area.appendChild(line);
    });
  } catch (error) {
    console.error("Comments:", error.message);
  }
}


// ========================================
// SHARE POST
// ========================================

async function sharePost(post) {
  const url = location.origin + "/#post-" + post.id;

  try {
    if (navigator.share) {
      await navigator.share({
        title: "MASTI Post",
        text: post.caption || "Check out this MASTI post!",
        url
      });
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(url);
      alert("Post link copied!");
    } else {
      prompt("Copy this post link:", url);
    }
  } catch (error) {
    if (error.name !== "AbortError") {
      alert("Unable to share this post.");
    }
  }
}


// ========================================
// EXPLORE
// ========================================

async function loadExplore() {
  const area = document.getElementById("exploreFeed");
  area.innerHTML = "Loading...";

  try {
    const posts = await getPosts();
    area.innerHTML = "";

    posts.forEach(post => {
      area.appendChild(makePostCard(post, post.username));
    });

    if (!posts.length) area.textContent = "No posts to explore.";
  } catch (error) {
    area.textContent = error.message;
  }
}


// ========================================
// REELS
// ========================================

async function loadReels() {
  const area = document.getElementById("reelsFeed");
  area.innerHTML = "Loading videos...";

  try {
    const posts = await getPosts();
    const videos = posts.filter(post => post.media_type === "video");

    area.innerHTML = "";

    videos.forEach(post => {
      area.appendChild(makePostCard(post, post.username));
    });

    if (!videos.length) area.textContent = "No Reels available yet.";
  } catch (error) {
    area.textContent = error.message;
  }
}


// ========================================
// PROFILE
// ========================================

async function loadProfile() {
  if (!currentUser) return;

  try {
    const { data: profile, error: profileError } = await supabaseClient
      .from("profiles")
      .select("username")
      .eq("id", currentUser.id)
      .maybeSingle();

    if (profileError) throw profileError;

    document.getElementById("profileUsername").textContent =
      "@" + (profile?.username || "MASTI User");

    const posts = await getPosts();
    const mine = posts.filter(p => p.user_id === currentUser.id);

    document.getElementById("myPostCount").textContent = mine.length;

    const { count: followers, error: followerError } =
      await supabaseClient
        .from("user_follows")
        .select("*", { count: "exact", head: true })
        .eq("following_id", currentUser.id);

    if (followerError) throw followerError;

    const { count: following, error: followingError } =
      await supabaseClient
        .from("user_follows")
        .select("*", { count: "exact", head: true })
        .eq("follower_id", currentUser.id);

    if (followingError) throw followingError;

    document.getElementById("myFollowersCount").textContent =
      followers || 0;

    document.getElementById("myFollowingCount").textContent =
      following || 0;

    const area = document.getElementById("myPosts");
    area.innerHTML = "";

    mine.forEach(post => {
      area.appendChild(makePostCard(post, post.username));
    });

  } catch (error) {
    console.error("Profile error:", error.message);
    alert("Profile could not load: " + error.message);
  }
}

// ========================================
// SEARCH
// ========================================

const searchInput = document.getElementById("searchInput");

if (searchInput) {
  searchInput.addEventListener("input", async () => {
    const query = searchInput.value.trim().toLowerCase();
    if (!query) return;

    showPage("explore");

    const area = document.getElementById("exploreFeed");
    area.innerHTML = "Searching...";

    try {
      const posts = await getPosts();

      const results = posts.filter(post =>
        post.username.toLowerCase().includes(query) ||
        (post.caption || "").toLowerCase().includes(query)
      );

      area.innerHTML = "";

      results.forEach(post => {
        area.appendChild(makePostCard(post, post.username));
      });

      if (!results.length) area.textContent = "No matching posts.";
    } catch (error) {
      area.textContent = error.message;
    }
  });
}


// ========================================
// THEME
// ========================================

function loadTheme() {
  document.body.classList.add("light-theme");
}


// ========================================
// RESTORE SESSION
// ========================================

async function initializeApp() {
  loadTheme();

  const { data, error } = await supabaseClient.auth.getSession();

  if (error) console.error(error.message);

  if (data.session?.user) {
    currentUser = data.session.user;
    
    await ensureProfile(currentUser);
    await loadFollowingIds();
    showApp();
  } else {
    currentUser = null;
    authSection.hidden = false;
    appSection.hidden = true;
  }
}


// ========================================
// START
// ========================================

supabaseClient.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_OUT") currentUser = null;
});

initializeApp();
// ========================================
// MASTI FOLLOW SYSTEM
// ========================================

async function loadFollowingIds() {
  followingIds = new Set();

  const { data, error } = await supabaseClient
    .from("user_follows")
    .select("following_id")
    .eq("follower_id", currentUser.id);

  if (error) {
    console.error("Follow list:", error.message);
    return;
  }

  (data || []).forEach(item => {
    followingIds.add(item.following_id);
  });
}

async function toggleFollow(userId, button) {
  if (!currentUser || userId === currentUser.id) return;

  button.disabled = true;

  try {
    if (followingIds.has(userId)) {
      const { error } = await supabaseClient
        .from("user_follows")
        .delete()
        .eq("follower_id", currentUser.id)
        .eq("following_id", userId);

      if (error) throw error;

      followingIds.delete(userId);
      button.textContent = "＋ Follow";
      button.classList.remove("following");
    } else {
      const { error } = await supabaseClient
        .from("user_follows")
        .insert({
          follower_id: currentUser.id,
          following_id: userId
        });

      if (error) throw error;

      followingIds.add(userId);
      button.textContent = "✓ Following";
      button.classList.add("following");
    }

    if (!document.getElementById("profilePage").hidden) {
      loadProfile();
    }
  } catch (error) {
    alert("Follow update failed: " + error.message);
  } finally {
    button.disabled = false;
  }
}


// ========================================
// MASTI STORY UPLOAD
// ========================================

async function createStory() {
  const input = document.getElementById("storyFile");
  const file = input.files[0];

  if (!file || !currentUser) return;

  const allowed = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "video/mp4",
    "video/webm",
    "video/quicktime"
  ];

  if (!allowed.includes(file.type)) {
    alert("Please select a supported image or video.");
    input.value = "";
    return;
  }

  if (file.size > 50 * 1024 * 1024) {
    alert("Maximum story size is 50 MB.");
    input.value = "";
    return;
  }

  const extension = file.name.split(".").pop().toLowerCase();
  const filePath =
    currentUser.id + "/" +
    Date.now() + "-" +
    Math.random().toString(36).slice(2) +
    "." + extension;

  try {
    const { error: uploadError } = await supabaseClient.storage
      .from("masti-stories")
      .upload(filePath, file, {
        upsert: false,
        contentType: file.type
      });

    if (uploadError) throw uploadError;

    const { data } = supabaseClient.storage
      .from("masti-stories")
      .getPublicUrl(filePath);

    const mediaType = file.type.startsWith("video/")
      ? "video"
      : "image";

    const { error } = await supabaseClient
      .from("user_stories")
      .insert({
        user_id: currentUser.id,
        media_url: data.publicUrl,
        media_type: mediaType
      });

    if (error) {
      await supabaseClient.storage
        .from("masti-stories")
        .remove([filePath]);

      throw error;
    }

    alert("Your Story is live!");
    await loadStories();

  } catch (error) {
    alert("Story upload failed: " + error.message);
  } finally {
    input.value = "";
  }
}


// ========================================
// LOAD REAL STORIES
// ========================================

async function loadStories() {
  const area = document.getElementById("storyList");
  if (!area || !currentUser) return;

  area.innerHTML = "<p>Loading stories...</p>";

  try {
    const { data: stories, error } = await supabaseClient
      .from("user_stories")
      .select("id,user_id,media_url,media_type,created_at,expires_at")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false });

    if (error) throw error;

    const userIds = [...new Set((stories || []).map(s => s.user_id))];
    let profileMap = {};

    if (userIds.length) {
      const { data: profiles, error: profileError } = await supabaseClient
        .from("profiles")
        .select("id,username")
        .in("id", userIds);

      if (profileError) throw profileError;

      (profiles || []).forEach(profile => {
        profileMap[profile.id] = profile.username;
      });
    }

    area.innerHTML = "";

    const myButton = document.createElement("button");
    myButton.className = "story-user";
    myButton.innerHTML =
      '<span class="story-placeholder">＋</span><small>Your Story</small>';
    myButton.onclick = () => document.getElementById("storyFile").click();
    area.appendChild(myButton);

    const seenUsers = new Set();

    (stories || []).forEach(story => {
      if (seenUsers.has(story.user_id)) return;
      seenUsers.add(story.user_id);

      const username = profileMap[story.user_id] || "MASTI User";
      const item = document.createElement("button");
      item.className = "story-user";

      const avatar = document.createElement("span");
      avatar.className = "story-placeholder";
      avatar.textContent = username.charAt(0).toUpperCase();

      const label = document.createElement("small");
      label.textContent = username;

      item.append(avatar, label);

      item.onclick = () => {
        const userStories = stories.filter(
          s => s.user_id === story.user_id
        );

        const storyUrls = userStories.map(s => s.media_url);
        const message = username + "'s Story:\n\n" +
          storyUrls.join("\n");

        alert(message);

        window.open(story.media_url, "_blank", "noopener");
      };

      area.appendChild(item);
    });

    if (!stories || !stories.length) {
      const empty = document.createElement("small");
      empty.textContent = "No active stories yet.";
      area.appendChild(empty);
    }

  } catch (error) {
    area.textContent = "Could not load stories: " + error.message;
  }
}
