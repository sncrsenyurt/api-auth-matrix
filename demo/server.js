import { createServer } from "node:http";

const orders = {
  "1001": { id: "1001", owner: "user", sku: "mug" },
  "1002": { id: "1002", owner: "other_user", sku: "lamp" },
};

const tokens = new Map([
  ["Bearer user-token", "user"],
  ["Bearer other-token", "other_user"],
  ["Bearer admin-token", "admin"],
]);

const port = Number(process.env.PORT || 3000);
const host = "127.0.0.1";

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://${host}`);
  const method = req.method ?? "GET";
  req.on("end", () => {
    const status = route(method, url.pathname, caller(req.headers.authorization));
    const body = payload(method, url.pathname, status);
    res.statusCode = status;
    if (body) res.setHeader("content-type", "application/json");
    res.end(body || "");
  });
  req.resume();
});

server.listen(port, host, () => {
  console.log(`demo listening on http://${host}:${port}`);
});

function caller(header) {
  if (!header) return "anonymous";
  return tokens.get(header) ?? "unknown";
}

function route(method, path, who) {
  if (method === "GET" && path === "/health") return 200;
  if (method === "GET" && path === "/orders") return 200;
  if (method === "GET" && path === "/me") return signedIn(who) ? 200 : 401;

  const id = orderId(path);
  if (!id) return 404;
  if (!orders[id]) return 404;

  if (method === "GET") {
    if (!signedIn(who)) return 401;
    if (who === "admin") return 403;
    return 200;
  }
  if (method === "DELETE") {
    if (!signedIn(who)) return 401;
    return 204;
  }
  return 404;
}

function payload(method, path, status) {
  if (status !== 200 || method !== "GET") return "";
  if (path === "/orders") return JSON.stringify(Object.values(orders));
  if (path === "/me") return JSON.stringify({ ok: true });
  const id = orderId(path);
  if (id && orders[id]) return JSON.stringify(orders[id]);
  return "";
}

function orderId(path) {
  const match = /^\/orders\/([^/]+)$/.exec(path);
  return match ? decodeURIComponent(match[1]) : "";
}

function signedIn(who) {
  return who === "user" || who === "other_user" || who === "admin";
}
