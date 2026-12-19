import fs from "node:fs";
import path from "node:path";
import http from "node:http";

const OUT_DIR = path.join(process.cwd(), "out");
const VIEWPORTS = [1280, 1024, 390];

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || "/").split("?")[0];
      let filePath = path.join(OUT_DIR, urlPath);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, "index.html");
      }
      if (!fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const ext = path.extname(filePath);
      res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function getCdpWebSocketUrl(port = 9222) {
  const res = await fetch(`http://127.0.0.1:${port}/json/list`);
  const targets = await res.json();
  const page = targets.find((t) => t.type === "page") || targets[0];
  if (!page?.webSocketDebuggerUrl) {
    throw new Error("No Chromium page target found on port 9222.");
  }
  return page.webSocketDebuggerUrl;
}

class CdpClient {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
}

async function main() {
  if (!fs.existsSync(OUT_DIR)) {
    console.error("Missing out/ directory. Run npm run build first.");
    process.exit(1);
  }

  let wsUrl;
  try {
    wsUrl = await getCdpWebSocketUrl(Number(process.env.CDP_PORT || 9222));
  } catch (err) {
    console.log(
      `Skipping check:diagrams (no Chromium remote debugging on port 9222: ${err.message})`
    );
    return;
  }

  const { server, port } = await startStaticServer();
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", reject);
  });

  const cdp = new CdpClient(ws);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");

  const topicsDir = path.join(OUT_DIR, "topics");
  const slugs = fs.readdirSync(topicsDir).filter((d) => fs.statSync(path.join(topicsDir, d)).isDirectory());

  const issues = [];
  for (const width of VIEWPORTS) {
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width,
      height: 900,
      deviceScaleFactor: 1,
      mobile: width < 500,
    });

    for (const slug of slugs) {
      await cdp.send("Page.navigate", { url: `http://127.0.0.1:${port}/topics/${slug}/` });
      await new Promise((r) => setTimeout(r, 350));

      const evalRes = await cdp.send("Runtime.evaluate", {
        returnByValue: true,
        expression: `(() => {
          const btns = Array.from(document.querySelectorAll('button'));
          const inter = btns.find(b => b.textContent?.trim() === 'Intermediate');
          if (inter) inter.click();
          const svgs = Array.from(document.querySelectorAll('.not-prose svg'));
          return svgs.map(svg => {
            const vb = svg.viewBox?.baseVal;
            const natural = vb?.width || 0;
            const rendered = Number(svg.getAttribute('width') || 0);
            const frame = svg.closest('.not-prose');
            const available = frame ? frame.clientWidth : 0;
            return {
              natural,
              rendered,
              scale: natural ? +(rendered / natural).toFixed(2) : 1,
              overflow: rendered > available + 2,
            };
          });
        })()`,
      });

      const items = evalRes.result?.value || [];
      for (const item of items) {
        if (width === 1280 && (item.scale < 1 || item.overflow)) {
          issues.push({ width, slug, ...item });
        }
      }
    }
  }

  ws.close();
  server.close();
  console.log(`Checked ${slugs.length} topics across ${VIEWPORTS.join("/")} px. 1280px issues: ${issues.length}`);
  if (issues.length > 0) {
    console.table(issues.slice(0, 20));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
