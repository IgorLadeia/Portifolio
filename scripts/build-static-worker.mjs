import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const server = path.join(dist, "server");
const includeRoots = ["index.html", "projetos", "assets"];

async function walk(target) {
  const fullPath = path.join(root, target);
  const entries = await readdir(fullPath, { withFileTypes: true }).catch(() => []);
  const files = [];

  for (const entry of entries) {
    const relative = path.join(target, entry.name);
    if (entry.isDirectory()) {
      files.push(...await walk(relative));
    } else if (entry.isFile()) {
      files.push(relative.replaceAll("\\", "/"));
    }
  }

  return files;
}

async function collectFiles() {
  const files = [];

  for (const target of includeRoots) {
    if (target.endsWith(".html")) {
      files.push(target);
    } else {
      files.push(...await walk(target));
    }
  }

  return files;
}

function contentType(file) {
  if (file.endsWith(".html")) return "text/html; charset=utf-8";
  if (file.endsWith(".css")) return "text/css; charset=utf-8";
  if (file.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (file.endsWith(".pdf")) return "application/pdf";
  if (file.endsWith(".png")) return "image/png";
  if (file.endsWith(".jpg") || file.endsWith(".jpeg")) return "image/jpeg";
  if (file.endsWith(".webp")) return "image/webp";
  return "application/octet-stream";
}

const files = await collectFiles();
const manifest = {};

for (const file of files) {
  const buffer = await readFile(path.join(root, file));
  manifest[`/${file}`] = {
    contentType: contentType(file),
    body: buffer.toString("base64")
  };
}

manifest["/"] = manifest["/index.html"];
manifest["/projetos/progresso-academico"] = manifest["/projetos/progresso-academico.html"];

const worker = `const files = ${JSON.stringify(manifest)};

function decodeBase64(value) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const cleanPath = url.pathname.endsWith("/") && url.pathname !== "/"
      ? url.pathname.slice(0, -1)
      : url.pathname;
    const file = files[cleanPath] || files[url.pathname] || files["/index.html"];

    return new Response(decodeBase64(file.body), {
      headers: {
        "content-type": file.contentType,
        "cache-control": file.contentType === "text/html; charset=utf-8"
          ? "public, max-age=60"
          : "public, max-age=31536000, immutable"
      }
    });
  }
};
`;

await rm(dist, { recursive: true, force: true });
await mkdir(server, { recursive: true });
await writeFile(path.join(server, "index.js"), worker);

console.log(`Built ${files.length} static files into dist/server/index.js`);
