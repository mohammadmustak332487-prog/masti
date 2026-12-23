
import express from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const app = express();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 10000;

const publicDir = path.join(__dirname, "public");

const WEB_DIR = fs.existsSync(
  path.join(publicDir, "index.html")
)
  ? publicDir
  : __dirname;

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

app.use(express.static(WEB_DIR));

app.get("/health", (req, res) => {
  res.json({
    success: true,
    app: "MASTI",
    status: "online"
  });
});

app.get("*", (req, res) => {
  const indexPath = path.join(WEB_DIR, "index.html");

  if (!fs.existsSync(indexPath)) {
    return res.status(404).send(
      "MASTI Error: index.html not found. Check GitHub files."
    );
  }

  res.sendFile(indexPath);
});

app.listen(PORT, "0.0.0.0", () => {
  console.log("MASTI running on port " + PORT);
  console.log("Website directory: " + WEB_DIR);
});
