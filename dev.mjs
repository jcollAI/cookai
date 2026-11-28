import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import handler from "./api/search.js";
import products from "./api/products.js";
import authConfig from "./api/auth-config.js";
import authSdk from "./api/auth-sdk.js";
const routes = {
  "/api/search": handler,
  "/api/products": products,
  "/api/auth-config": authConfig,
  "/api/auth-sdk": authSdk,
};
const root = process.cwd();
http
  .createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (Object.hasOwn(routes, url.pathname)) {
      req.query = Object.fromEntries(url.searchParams);
      res.status = (n) => {
        res.statusCode = n;
        return res;
      };
      res.json = (j) => {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(j));
      };
      return routes[url.pathname](req, res);
    }
    try {
      if (
        url.pathname.startsWith("/.") ||
        url.pathname.startsWith("/node_modules") ||
        url.pathname.startsWith("/tests") ||
        url.pathname.startsWith("/docs")
      )
        throw Error();
      const filename = path.resolve(
        root,
        "." + (url.pathname === "/" ? "/index.html" : url.pathname),
      );
      if (!filename.startsWith(root + path.sep)) throw Error();
      const data = await readFile(filename);
      res.setHeader(
        "Content-Type",
        {
          html: "text/html",
          js: "application/javascript",
          css: "text/css",
          json: "application/json",
          webmanifest: "application/manifest+json",
          png: "image/png",
          svg: "image/svg+xml",
        }[filename.split(".").pop()] || "text/plain",
      );
      res.end(data);
    } catch {
      res.statusCode = 404;
      res.end("Not found");
    }
  })
  .listen(3000, "0.0.0.0", () => console.log("CookAI http://localhost:3000"));
