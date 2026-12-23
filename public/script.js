
// ==========================================
// MASTI SOCIAL MEDIA - COMPLETE SCRIPT
// ==========================================

// SUPABASE CONFIGURATION
const SUPABASE_URL = "https://zlgyrmtheipqymldawur.supabase.co";

const SUPABASE_KEY =
  "sb_publishable_Psf4o3l6DtKoSdH6DKROUA_9M_Nqc8r";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

// GLOBAL VARIABLES
let currentUser = null;

const authSection = document.getElementById("authSection");
const appSection = document.getElementById("appSection");
const feed = document.getElementById("feed");


// ==========================================
// SHOW MESSAGE
// ==========================================

function showMessage(message) {
  const authMessage = document.getElementById("authMessage");

  if (authMessage) {
    authMessage.textContent = message;
  } else {
    alert(message);
  }
}


// ==========================================
// CREATE / UPDATE USER PROFILE
// ==========================================

async function ensureProfile(user) {
  const username =
    user.user_metadata?.username ||
    user.user_metadata?.full_name ||
    user.email?.split("@")[0] ||
    "MASTI User";

  const { error } = await supabaseClient
    .from("profiles")
    .upsert(
      {
        id: user.id,
        username: username
      },
      {
        onConflict: "id",
        ignoreDuplicates: true
      }
    );

  if (error) {
    console.error("Profile error:", error.message);
  }
}


// ==========================================
// CREATE ACCOUNT
// ==========================================

async function login() {
  const username =
    document.getElementById("username").value.trim();

  const email =
    document.getElementById("email").value.trim();

  const password =
    document.getElementById("password").value;

  if (!username || !email || !password) {
    showMessage("Please fill all fields.");
    return;
  }

  if (password.length < 6) {
    showMessage("Password must be at least 6 characters.");
    return;
  }

  showMessage("Creating your account...");

  try {
    const { data, error } = await supabaseClient.auth.signUp({
      email: email,
      password: password,
      options: {
        data: {
          username: username,
          full_name: username
        }
      }
    });

    if (error) throw error;

    if (data.user) {
      if (data.session) {
        currentUser = data.user;
        await ensureProfile(currentUser);
        showApp();
      } else {
        showMessage(
          "Account created! Please verify your email, then login."
        );
      }
    }

  } catch (error) {
    showMessage("Signup failed: " + error.message);
  }
}


// ==========================================
// LOGIN
// ==========================================

async function signIn() {
  const email =
    document.getElementById("email").value.trim();

  const password =
    document.getElementById("password").value;

  if (!email || !password) {
    showMessage("Enter email and password.");
    return;
  }

  showMessage("Logging in...");

  try {
    const { data, error } =
      await supabaseClient.auth.signInWithPassword({
        email: email,
        password: password
      });

    if (error) throw error;

    currentUser = data.user;

    await ensureProfile(currentUser);

    showApp();

  } catch (error) {
    showMessage("Login failed: " + error.message);
  }
}


// ==========================================
// LOGOUT
// ==========================================

async function logout() {
  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    alert("Logout failed: " + error.message);
    return;
  }

  currentUser = null;

  location.reload();
}


// ==========================================
// SHOW DASHBOARD
// ==========================================

function showApp() {
  if (authSection) {
    authSection.hidden = true;
  }

  if (appSection) {
    appSection.hidden = false;
  }

  loadPosts();
}


// ==========================================
// CREATE POST - IMAGE / VIDEO UPLOAD
// ==========================================

async function createPost() {
  if (!currentUser) {
    alert("Please login first.");
    return;
  }

  const caption =
    document.getElementById("postText").value.trim();

  const fileInput =
    document.getElementById("postImage");

  const file = fileInput.files[0];

  if (!caption && !file) {
    alert("Write something or select a photo/video.");
    return;
  }

  let mediaUrl = null;
  let mediaType = null;
  let uploadedFilePath = null;

  const button =
    document.querySelector(".create-post button");

  if (button) {
    button.disabled = true;
    button.textContent = "Uploading...";
  }

  try {

    // UPLOAD MEDIA
    if (file) {
      const allowedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif",
        "video/mp4",
        "video/webm",
        "video/quicktime"
      ];

      if (!allowedTypes.includes(file.type)) {
        throw new Error("Unsupported image/video format.");
      }

      if (file.size > 50 * 1024 * 1024) {
        throw new Error("Maximum file size is 50 MB.");
      }

      mediaType = file.type.startsWith("video/")
        ? "video"
        : "image";

      const extension =
        file.name.split(".").pop().toLowerCase();

      uploadedFilePath =
        currentUser.id +
        "/" +
        Date.now() +
        "-" +
        Math.random().toString(36).slice(2) +
        "." +
        extension;

      const { error: uploadError } =
        await supabaseClient.storage
          .from("masti-posts")
          .upload(uploadedFilePath, file, {
            cacheControl: "3600",
            upsert: false,
            contentType: file.type
          });

      if (uploadError) throw uploadError;

      const { data: publicData } =
        supabaseClient.storage
          .from("masti-posts")
          .getPublicUrl(uploadedFilePath);

      mediaUrl = publicData.publicUrl;
    }

    // SAVE POST IN DATABASE
    const { error: postError } =
      await supabaseClient
        .from("posts")
        .insert({
          user_id: currentUser.id,
          caption: caption,
          media_url: mediaUrl,
          media_type: mediaType
        });

    if (postError) throw postError;

    document.getElementById("postText").value = "";
    fileInput.value = "";

    alert("Your post has been shared!");

    await loadPosts();

  } catch (error) {

    // REMOVE UPLOADED FILE IF POST SAVE FAILED
    if (uploadedFilePath) {
      await supabaseClient.storage
        .from("masti-posts")
        .remove([uploadedFilePath]);
    }

    alert("Post failed: " + error.message);

  } finally {

    if (button) {
      button.disabled = false;
      button.textContent = "Share Post";
    }
  }
}


// ==========================================
// DELETE OWN POST
// ==========================================

async function deletePost(postId, mediaUrl) {
  if (!currentUser) {
    alert("Please login first.");
    return;
  }

  const confirmed = confirm(
    "Are you sure you want to delete this post?"
  );

  if (!confirmed) return;

  try {

    // DELETE POST FROM DATABASE
    const { data, error } = await supabaseClient
      .from("posts")
      .delete()
      .eq("id", postId)
      .eq("user_id", currentUser.id)
      .select("id");

    if (error) throw error;

    if (!data || data.length === 0) {
      alert("You can delete only your own posts.");
      return;
    }

    // DELETE MEDIA FROM STORAGE
    if (mediaUrl) {
      try {
        const url = new URL(mediaUrl);

        const marker =
          "/storage/v1/object/public/masti-posts/";

        const index = url.pathname.indexOf(marker);

        if (index !== -1) {
          const filePath = decodeURIComponent(
            url.pathname.substring(index + marker.length)
          );

          const { error: storageError } =
            await supabaseClient.storage
              .from("masti-posts")
              .remove([filePath]);

          if (storageError) {
            console.error(
              "Media cleanup error:",
              storageError.message
            );
          }
        }

      } catch (storageError) {
        console.error("Media cleanup error:", storageError);
      }
    }

    alert("Post deleted successfully!");

    await loadPosts();

  } catch (error) {
    alert("Delete failed: " + error.message);
  }
}


// ==========================================
// LOAD POSTS / EXPLORE FEED
// ==========================================

async function loadPosts() {
  if (!currentUser || !feed) return;

  feed.innerHTML =
    "<h2>Explore Feed</h2><p>Loading posts...</p>";

  try {

    const { data: posts, error } =
      await supabaseClient
        .from("posts")
        .select(
          "id,user_id,caption,media_url,media_type,created_at"
        )
        .order("created_at", {
          ascending: false
        });

    if (error) throw error;

    const userIds = [
      ...new Set((posts || []).map(post => post.user_id))
    ];

    let profileMap = {};

    // LOAD USERNAMES
    if (userIds.length > 0) {
      const { data: profiles, error: profileError } =
        await supabaseClient
          .from("profiles")
          .select("id,username")
          .in("id", userIds);

      if (profileError) {
        console.error("Profile loading error:", profileError);
      }

      (profiles || []).forEach(profile => {
        profileMap[profile.id] = profile.username;
      });
    }

    feed.innerHTML = "<h2>Explore Feed</h2>";

    if (!posts || posts.length === 0) {
      feed.innerHTML +=
        "<p>No posts yet. Be the first to share!</p>";
      return;
    }

    // DISPLAY EACH POST
    posts.forEach(post => {

      const card = document.createElement("article");
      card.className = "post";

      // USERNAME
      const heading = document.createElement("h3");

      heading.textContent =
        "@" +
        (profileMap[post.user_id] || "MASTI User");

      card.appendChild(heading);

      // CAPTION
      const paragraph = document.createElement("p");

      paragraph.textContent = post.caption || "";

      card.appendChild(paragraph);

      // IMAGE / VIDEO
      if (post.media_url) {

        const media = document.createElement(
          post.media_type === "video"
            ? "video"
            : "img"
        );

        media.src = post.media_url;

        if (post.media_type === "video") {
          media.controls = true;
          media.playsInline = true;
          media.preload = "metadata";
        } else {
          media.alt = "MASTI post";
          media.loading = "lazy";
        }

        media.style.width = "100%";
        media.style.maxHeight = "500px";
        media.style.objectFit = "contain";
        media.style.borderRadius = "12px";

        card.appendChild(media);
      }

      // POST DATE
      const date = document.createElement("small");

      date.textContent = post.created_at
        ? new Date(post.created_at).toLocaleString()
        : "";

      card.appendChild(date);

      // DELETE BUTTON - ONLY POST OWNER
      if (post.user_id === currentUser.id) {

        const deleteButton =
          document.createElement("button");

        deleteButton.textContent = "🗑️ Delete Post";
        deleteButton.className = "delete-post";

        deleteButton.onclick = () => {
          deletePost(post.id, post.media_url);
        };

        card.appendChild(deleteButton);
      }

      feed.appendChild(card);
    });

  } catch (error) {

    feed.textContent =
      "Could not load posts: " + error.message;

  }
}


// ==========================================
// DARK / LIGHT THEME
// ==========================================

const themeBtn = document.getElementById("themeBtn");

if (themeBtn) {

  themeBtn.addEventListener("click", () => {

    document.body.classList.toggle("light-theme");

    const isLight =
      document.body.classList.contains("light-theme");

    themeBtn.textContent = isLight ? "☀️" : "🌙";

    localStorage.setItem(
      "masti-theme",
      isLight ? "light" : "dark"
    );

  });

}

function loadTheme() {

  const savedTheme =
    localStorage.getItem("masti-theme");

  if (savedTheme === "light") {
    document.body.classList.add("light-theme");

    if (themeBtn) {
      themeBtn.textContent = "☀️";
    }
  }
}


// ==========================================
// RESTORE LOGIN SESSION
// ==========================================

async function initializeApp() {

  loadTheme();

  const {
    data: { session },
    error
  } = await supabaseClient.auth.getSession();

  if (error) {
    console.error("Session error:", error.message);
  }

  if (session && session.user) {

    currentUser = session.user;

    await ensureProfile(currentUser);

    showApp();

  } else {

    currentUser = null;

    if (authSection) {
      authSection.hidden = false;
    }

    if (appSection) {
      appSection.hidden = true;
    }
  }

}


// ==========================================
// AUTH STATE LISTENER
// ==========================================

supabaseClient.auth.onAuthStateChange(
  (event, session) => {

    if (event === "SIGNED_OUT") {
      currentUser = null;
    }

  }
);


// ==========================================
// START MASTI
// ==========================================

initializeApp();
