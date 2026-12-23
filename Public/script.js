
const authSection = document.getElementById("authSection");
const appSection = document.getElementById("appSection");
const feed = document.getElementById("feed");

let currentUser = localStorage.getItem("mastiUser");

function login() {
  const username = document.getElementById("username").value.trim();
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  if (!username || !email || !password) {
    document.getElementById("authMessage").textContent =
      "Please fill all fields.";
    return;
  }

  if (password.length < 6) {
    document.getElementById("authMessage").textContent =
      "Password must be at least 6 characters.";
    return;
  }

  currentUser = username;
  localStorage.setItem("mastiUser", username);
  showApp();
}

function logout() {
  localStorage.removeItem("mastiUser");
  currentUser = null;
  location.reload();
}

function showApp() {
  authSection.hidden = true;
  appSection.hidden = false;
  loadPosts();
}

function createPost() {
  const text = document.getElementById("postText").value.trim();
  const file = document.getElementById("postImage").files[0];

  if (!text && !file) {
    alert("Write something or select a photo/video.");
    return;
  }

  const posts = JSON.parse(localStorage.getItem("mastiPosts") || "[]");

  const post = {
    id: Date.now(),
    user: currentUser,
    text,
    media: file ? URL.createObjectURL(file) : "",
    type: file ? file.type : "",
    likes: 0
  };

  posts.unshift(post);
  localStorage.setItem("mastiPosts", JSON.stringify(posts));

  document.getElementById("postText").value = "";
  document.getElementById("postImage").value = "";
  loadPosts();
}

function loadPosts() {
  const posts = JSON.parse(localStorage.getItem("mastiPosts") || "[]");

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

if (currentUser) {
  showApp();
}
