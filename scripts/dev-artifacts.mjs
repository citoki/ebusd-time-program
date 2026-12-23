// Dev server only: serves the README preview at /readme/ and the built documentation at /docs/, and rebuilds
// both on start when their sources are newer:
//   readme-preview.html  <- README.md               (scripts/preview-readme.sh, needs `gh`)
//   site/                <- docs/**, zensical.toml  (`uvx zensical build`, needs `uv`)
// DEV_ARTIFACTS=0 skips the rebuilds (the smoke test does); so do Vitest runs, which load this config too.
import { spawn } from "node:child_process";
import { createReadStream, existsSync, readdirSync, statSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const README_OUT = join(ROOT, "readme-preview.html");
const SITE = join(ROOT, "site");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

/** Newest modification time of the files below `path` (or of `path` itself), 0 when missing. */
function newest(path) {
  if (!existsSync(path)) return 0;
  const st = statSync(path);
  if (!st.isDirectory()) return st.mtimeMs;
  return Math.max(0, ...readdirSync(path).map((name) => newest(join(path, name))));
}

const mtime = (path) => (existsSync(path) ? statSync(path).mtimeMs : 0);

/** Runs a command in the project root; resolves with its exit code and output (errors included). */
function run(cmd, args) {
  return new Promise((done) => {
    let output = "";
    const child = spawn(cmd, args, { cwd: ROOT });
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));
    child.on("error", (e) => done({ code: -1, output: String(e.message) }));
    child.on("close", (code) => done({ code, output }));
  });
}

/** Per artifact: undefined = up to date or not started, "building", or the error of the last build. */
const state = { readme: undefined, docs: undefined };

async function rebuild(key, label, stale, cmd, args, logger) {
  if (!stale) {
    logger.info(`  ${label}: up to date`);
    return;
  }
  state[key] = "building";
  logger.info(`  ${label}: building …`);
  const start = Date.now();
  const { code, output } = await run(cmd, args);
  if (code === 0) {
    state[key] = undefined;
    logger.info(`  ${label}: built in ${((Date.now() - start) / 1000).toFixed(1)} s`);
  } else {
    state[key] = `${cmd} ${args.join(" ")} failed:\n${output.trim()}`;
    logger.warn(`  ${label}: build failed, see the page for details`);
  }
}

function refresh(logger) {
  const readmeStale = mtime(README_OUT) < Math.max(mtime(join(ROOT, "README.md")), mtime(join(ROOT, "scripts/preview-readme.sh")));
  const docsStale = mtime(join(SITE, "index.html")) < Math.max(newest(join(ROOT, "docs")), mtime(join(ROOT, "zensical.toml")));
  void rebuild("readme", "README preview (/readme/)", readmeStale, "sh", ["scripts/preview-readme.sh"], logger);
  void rebuild("docs", "Documentation (/docs/)", docsStale, "uvx", ["zensical", "build", "--clean"], logger);
}

function message(res, title, text) {
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  res.statusCode = 503;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(
    `<!doctype html><meta charset="utf-8"><title>${esc(title)}</title>` +
      `<body style="font:14px system-ui;background:#0d0e10;color:#f2f2f2;padding:24px">` +
      `<h1 style="font-size:18px">${esc(title)}</h1><pre style="white-space:pre-wrap">${esc(text)}</pre>`,
  );
}

/** Sends `file` below `base`; false when it is not there (or outside of `base`). */
function send(res, base, file) {
  let path = resolve(base, `.${sep}${file}`);
  if (path !== base && !path.startsWith(base + sep)) return false;
  if (existsSync(path) && statSync(path).isDirectory()) path = join(path, "index.html");
  if (!existsSync(path)) return false;
  res.setHeader("Content-Type", MIME[extname(path)] ?? "application/octet-stream");
  res.setHeader("Cache-Control", "no-cache");
  createReadStream(path).pipe(res);
  return true;
}

/** Vite plugin, see the top of the file. */
export function devArtifacts() {
  return {
    name: "dev-artifacts",
    apply: "serve",
    configureServer(server) {
      if (process.env.DEV_ARTIFACTS !== "0" && !process.env.VITEST) refresh(server.config.logger);
      server.middlewares.use((req, res, next) => {
        const path = decodeURIComponent(new URL(req.url ?? "/", "http://dev").pathname);
        if (path === "/readme" || path === "/docs") {
          res.statusCode = 302;
          res.setHeader("Location", `${path}/`);
          return res.end();
        }
        const key = path.startsWith("/readme/") ? "readme" : path.startsWith("/docs/") ? "docs" : null;
        if (!key) return next();
        const rest = path.slice(key.length + 2);
        const title = key === "readme" ? "README preview" : "Documentation";
        if (state[key] === "building") return message(res, `${title} is being built …`, "Reload in a few seconds.");
        if (state[key]) return message(res, `${title}: build failed`, state[key]);
        // the README preview refers to its images as docs/assets/…, relative to the project root
        const found =
          key === "readme"
            ? rest === "" || rest === "index.html"
              ? send(res, ROOT, "readme-preview.html")
              : rest.startsWith("docs/assets/") && send(res, ROOT, rest)
            : send(res, SITE, rest);
        if (!found) message(res, `${title}: not found`, path);
      });
    },
  };
}
