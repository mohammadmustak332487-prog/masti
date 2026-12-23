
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

// Show message
function showMessage(message) {
  document.getElementById("authMessage").textContent = message;
}

// CREATE PROFILE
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
      username: username,
      full_name: username
    })
    .select()
    .single();

  if (insertError) throw insertError;

  currentProfile = data;
  return data;
}

// SIGNUP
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
        username: username,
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
      await ensureProfile(data.user);
      currentUser = data.user;
      showApp();
    } catch (err) {
      showMessage("Account created, but profile setup failed: " + err.message);
    }
  } else {
    showMessage("Account created! Check your email and verify it, then log in.");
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

// SHOW APP
function showApp() {
  authSection.hidden = true;
  appSection.hidden = false;

  loadPosts();

  const welcome = document.querySelector(".welcome h2");
  welcome.textContent = "Welcome, " +
    (currentProfile?.username || currentUser.email) + "!";
}

// CREATE POST - TEMPORARY LOCAL DEMO
function createPost() {
  const text = document.getElementById("postText").value.trim();
  const file = document.getElementById("postImage").files[0];

  if (!text && !file) {
    alert("Write something or select a photo/video.");
    return;
  }

  const posts = JSON.parse(
    localStorage.getItem("mastiPosts") || "[]"
  );

  posts.unshift({
    id: Date.now(),
    user: currentProfile?.username || "MASTI User",
    text,
    media: file ? URL.createObjectURL(file) : "",
    type: file ? file.type : "",
    likes: 0
  });

  localStorage.setItem("mastiPosts", JSON.stringify(posts));

  document.getElementById("postText").value = "";
  document.getElementById("postImage").value = "";

  loadPosts();
}

// LOAD POSTS - TEMPORARY LOCAL DEMO
function loadPosts() {
  const posts = JSON.parse(
    localStorage.getItem("mastiPosts") || "[]"
  );

  feed.innerHTML = "<h2>Explore Feed</h2>";

  posts.forEach(post => {
    const card = document.createElement("article");
    card.className = "post";

    const heading = document.createElement("h3");
    heading.textContent = post.user;

    const paragraph = document.createElement("p");
    paragraph.textContent = post.text;

    card.append(heading, paragraph);

    if (post.media) {
      const media = document.createElement(
        post.type.startsWith("video/") ? "video" : "img"
      );

      media.src = post.media;

      if (media.tagName === "VIDEO") {
        media.controls = true;
      }

      card.appendChild(media);
    }

    const likeButton = document.createElement("button");
    likeButton.textContent = `❤️ ${post.likes}`;

    likeButton.onclick = () => {
      post.likes++;
      localStorage.setItem("mastiPosts", JSON.stringify(posts));
      loadPosts();
    };

    card.appendChild(likeButton);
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

// CHECK EXISTING SESSION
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
