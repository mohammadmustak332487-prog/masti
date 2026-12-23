
const SUPABASE_URL = "https://zlgyrmtheipqymldawur.supabase.co";
const SUPABASE_KEY = "sb_publishable_Psf4o3l6DtKoSdH6DKROUA_9M_Nqc8r";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

const authSection = document.getElementById("authSection");
const appSection = document.getElementById("appSection");
const feed = document.getElementById("feed");

let currentUser = null;
let currentProfile = null;

const MAX_FILE_SIZE = 50 * 1024 * 1024;
const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/webm",
  "video/quicktime"
];

function showMessage(message) {
  document.getElementById("authMessage").textContent = message;
}

async function ensureProfile(user) {
  const { data: existing, error } = await supabaseClient
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (error) throw error;

  if (existing) {
    currentProfile = existing;
    return existing;
  }

  const username =
    user.user_metadata?.username ||
    user.email.split("@")[0] + "_" + user.id.slice(0, 5);

  const { data, error: insertError } = await supabaseClient
    .from("profiles")
    .insert({
      id: user.id,
      username,
      full_name: username
    })
    .select()
    .single();

  if (insertError) throw insertError;

  currentProfile = data;
  return data;
}

// SIGN UP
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

  showMessage("Creating your account...");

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

  if (error) {
    showMessage(error.message);
    return;
  }

  if (data.session && data.user) {
    try {
      currentUser = data.user;
      await ensureProfile(data.user);
      showApp();
    } catch (err) {
      showMessage("Profile setup failed: " + err.message);
    }
  } else {
    showMessage("Account created! Verify your email, then log in.");
  }
}

// LOGIN
async function signIn() {
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  if (!email || !password) {
    showMessage("Enter email and password.");
    return;
  }

  showMessage("Logging in...");

  const { data, error } = await supabaseClient.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    showMessage(error.message);
    return;
  }

  try {
    currentUser = data.user;
    await ensureProfile(data.user);
    showApp();
  } catch (err) {
    showMessage("Profile error: " + err.message);
  }
}

// LOGOUT
async function logout() {
  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    alert(error.message);
    return;
  }

  currentUser = null;
  currentProfile = null;
  location.reload();
}

// SHOW DASHBOARD
function showApp() {
  authSection.hidden = true;
  appSection.hidden = false;

  const welcome = document.querySelector(".welcome h2");
  welcome.textContent = "Welcome, " +
    (currentProfile?.username || currentUser.email) + "!";

  loadPosts();
}

// CREATE ONLINE POST
async function createPost() {
  if (!currentUser) {
    alert("Please login first.");
    return;
  }

  const text = document.getElementById("postText").value.trim();
  const fileInput = document.getElementById("postImage");
  const file = fileInput.files[0];

  if (!text && !file) {
    alert("Write something or select a photo/video.");
    return;
  }

  if (file) {
    if (!ALLOWED_TYPES.includes(file.type)) {
      alert("This file type is not supported.");
      return;
    }

    if (file.size > MAX_FILE_SIZE) {
      alert("Maximum upload size is 50 MB.");
      return;
    }
  }

  const shareButton = document.querySelector(".create-post button");
  shareButton.disabled = true;
  shareButton.textContent = "Uploading...";

  let mediaUrl = null;
  let mediaType = null;
  let uploadedPath = null;

  try {
    // Upload media to Supabase Storage
    if (file) {
      const extension = file.name.includes(".")
        ? file.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "")
        : "file";

      const fileName =
        Date.now() + "-" +
        Math.random().toString(36).slice(2) +
        "." + extension;

      uploadedPath = currentUser.id + "/" + fileName;

      const { error: uploadError } = await supabaseClient
        .storage
        .from("masti-posts")
        .upload(uploadedPath, file, {
          cacheControl: "3600",
          upsert: false,
          contentType: file.type
        });

      if (uploadError) throw uploadError;

      const { data: publicData } = supabaseClient
        .storage
        .from("masti-posts")
        .getPublicUrl(uploadedPath);

      mediaUrl = publicData.publicUrl;
      mediaType = file.type.startsWith("video/") ? "video" : "image";
    }

    // Save post details in database
    const { error: postError } = await supabaseClient
      .from("posts")
      .insert({
        user_id: currentUser.id,
        caption: text,
        media_url: mediaUrl,
        media_type: mediaType
      });

    if (postError) throw postError;

    document.getElementById("postText").value = "";
    fileInput.value = "";

    alert("Your post has been shared!");
    await loadPosts();

  } catch (err) {
    // Remove uploaded file if database insert failed
    if (uploadedPath) {
      await supabaseClient
        .storage
        .from("masti-posts")
        .remove([uploadedPath]);
    }

    alert("Post upload failed: " + err.message);
  } finally {
    shareButton.disabled = false;
    shareButton.textContent = "Share Post";
  }
}

// LOAD ONLINE FEED
async function loadPosts() {
  if (!currentUser) return;

  feed.innerHTML = "<h2>Explore Feed</h2><p>Loading posts...</p>";

  const { data: posts, error } = await supabaseClient
    .from("posts")
    .select("id,user_id,caption,media_url,media_type,created_at")
    .order("created_at", { ascending: false });

  if (error) {
    feed.innerHTML = "<h2>Explore Feed</h2>";
    const errorText = document.createElement("p");
    errorText.textContent = "Could not load posts: " + error.message;
    feed.appendChild(errorText);
    return;
  }

  const userIds = [...new Set((posts || []).map(post => post.user_id))];
  let profileMap = {};

  if (userIds.length) {
    const { data: profiles, error: profileError } = await supabaseClient
      .from("profiles")
      .select("id,username")
      .in("id", userIds);

    if (!profileError && profiles) {
      profiles.forEach(profile => {
        profileMap[profile.id] = profile.username;
      });
    }
  }

  feed.innerHTML = "<h2>Explore Feed</h2>";

  if (!posts || posts.length === 0) {
    const empty = document.createElement("p");
    empty.textContent = "No posts yet. Be the first to share something!";
    feed.appendChild(empty);
    return;
  }

  posts.forEach(post => {
    const card = document.createElement("article");
    card.className = "post";

    const heading = document.createElement("h3");
    heading.textContent =
      "@" + (profileMap[post.user_id] || "MASTI User");

    const paragraph = document.createElement("p");
    paragraph.textContent = post.caption || "";

    const date = document.createElement("small");
    date.textContent = post.created_at
      ? new Date(post.created_at).toLocaleString()
      : "";

    card.append(heading, paragraph);

    if (post.media_url) {
      let media;

      if (post.media_type === "video") {
        media = document.createElement("video");
        media.controls = true;
        media.playsInline = true;
        media.preload = "metadata";
      } else {
        media = document.createElement("img");
        media.alt = "MASTI post";
        media.loading = "lazy";
      }

      media.src = post.media_url;
      card.appendChild(media);
    }

    card.appendChild(date);
    feed.appendChild(card);
  });
}

// THEME
document.getElementById("themeBtn").onclick = () => {
  document.body.classList.toggle("dark");

  localStorage.setItem(
    "mastiTheme",
    document.body.classList.contains("dark") ? "dark" : "light"
  );
};

if (localStorage.getItem("mastiTheme") === "dark") {
  document.body.classList.add("dark");
}

// RESTORE LOGIN SESSION
async function initializeApp() {
  const { data, error } = await supabaseClient.auth.getSession();

  if (error) {
    showMessage(error.message);
    return;
  }

  if (data.session) {
    try {
      currentUser = data.session.user;
      await ensureProfile(currentUser);
      showApp();
    } catch (err) {
      showMessage("Profile error: " + err.message);
    }
  }
}

initializeApp();
