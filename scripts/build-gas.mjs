import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const tmpDist = path.join(root, ".gas-dist");
const outFile = path.join(root, "gas", "index.html");

const GAS_RUNTIME_SHIM = `<script>
(function () {
  var isGas = typeof window !== "undefined" && window.google && window.google.script && window.google.script.run;

  // Safe localStorage fallback for strict sandboxed iframes
  try {
    var _testKey = "__kaito_ls_test__";
    window.localStorage.setItem(_testKey, "1");
    window.localStorage.removeItem(_testKey);
  } catch (e) {
    var mem = {};
    try {
      Object.defineProperty(window, "localStorage", {
        value: {
          getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
          setItem: function (k, v) { mem[k] = String(v); },
          removeItem: function (k) { delete mem[k]; },
          clear: function () { mem = {}; }
        }
      });
    } catch (_) {}
  }

  // Safe history.pushState / replaceState inside Google Apps Script iframe
  if (isGas) {
    var origPush = window.history.pushState.bind(window.history);
    var origReplace = window.history.replaceState.bind(window.history);
    window.history.pushState = function (state, title, url) {
      try { return origPush(state, title, url); } catch (e) { return undefined; }
    };
    window.history.replaceState = function (state, title, url) {
      try { return origReplace(state, title, url); } catch (e) { return undefined; }
    };
  }

  function unwrapProxyStreamUrl(rawUrl) {
    if (typeof rawUrl !== "string") return rawUrl;
    if (rawUrl.indexOf("/api/proxy/stream?") === 0 || rawUrl.indexOf("api/proxy/stream?") === 0) {
      try {
        var qs = rawUrl.slice(rawUrl.indexOf("?") + 1);
        var params = new URLSearchParams(qs);
        var target = params.get("url");
        if (target) return target;
      } catch (e) {}
    }
    return rawUrl;
  }

  function parseProxyDownloadUrl(rawUrl) {
    if (typeof rawUrl !== "string") return null;
    if (rawUrl.indexOf("/api/proxy/download?") === 0 || rawUrl.indexOf("api/proxy/download?") === 0) {
      try {
        var qs = rawUrl.slice(rawUrl.indexOf("?") + 1);
        var params = new URLSearchParams(qs);
        var target = params.get("url");
        var filename = params.get("filename") || "x-media";
        if (target) return { url: target, filename: filename };
      } catch (e) {}
    }
    return null;
  }

  if (!isGas) return;

  // Intercept /api/* fetch calls -> google.script.run.gasApiRequest
  var origFetch = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = function (input, init) {
    var rawUrl = typeof input === "string" ? input : (input && input.url ? input.url : "");
    var relUrl = rawUrl;
    try {
      if (rawUrl.indexOf("http://") === 0 || rawUrl.indexOf("https://") === 0) {
        var parsed = new URL(rawUrl);
        if (parsed.pathname.indexOf("/api/") === 0) {
          relUrl = parsed.pathname + parsed.search;
        }
      }
    } catch (e) {}

    if (relUrl.indexOf("/api/proxy/stream?") === 0) {
      var direct = unwrapProxyStreamUrl(relUrl);
      return origFetch(direct, init);
    }

    if (relUrl.indexOf("/api/") === 0) {
      return new Promise(function (resolve, reject) {
        window.google.script.run
          .withSuccessHandler(function (res) {
            var status = res && typeof res.status === "number" ? res.status : 200;
            var body = res && typeof res.body === "string" ? res.body : JSON.stringify(res || {});
            resolve(new Response(body, {
              status: status,
              headers: { "Content-Type": "application/json; charset=utf-8" }
            }));
          })
          .withFailureHandler(function (err) {
            var msg = err && err.message ? err.message : String(err || "GAS RPC error");
            resolve(new Response(JSON.stringify({ success: false, error: msg }), {
              status: 500,
              headers: { "Content-Type": "application/json; charset=utf-8" }
            }));
          })
          .gasApiRequest(relUrl);
      });
    }

    return origFetch(input, init);
  };

  // Unwrap /api/proxy/stream for hls.js XHR requests
  var origXhrOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    var nextUrl = unwrapProxyStreamUrl(typeof url === "string" ? url : String(url || ""));
    var args = Array.prototype.slice.call(arguments);
    args[1] = nextUrl;
    return origXhrOpen.apply(this, args);
  };

  // Unwrap /api/proxy/stream for <video> and <audio> src assignments
  try {
    var mediaSrcDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "src");
    if (mediaSrcDesc && mediaSrcDesc.set) {
      Object.defineProperty(HTMLMediaElement.prototype, "src", {
        get: mediaSrcDesc.get,
        set: function (val) {
          return mediaSrcDesc.set.call(this, unwrapProxyStreamUrl(val));
        },
        configurable: true
      });
    }
  } catch (e) {}

  // Intercept <a download href="/api/proxy/download?..."> -> gasFetchMediaBase64
  var origAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    var href = this.getAttribute("href") || "";
    var dlInfo = parseProxyDownloadUrl(href);
    if (dlInfo) {
      var filename = this.getAttribute("download") || dlInfo.filename;
      window.google.script.run
        .withSuccessHandler(function (res) {
          if (res && res.ok && res.base64) {
            try {
              var bin = atob(res.base64);
              var arr = new Uint8Array(bin.length);
              for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
              var blob = new Blob([arr], { type: res.contentType || "application/octet-stream" });
              var blobUrl = URL.createObjectURL(blob);
              var a = document.createElement("a");
              a.href = blobUrl;
              a.download = filename;
              document.body.appendChild(a);
              origAnchorClick.call(a);
              document.body.removeChild(a);
              setTimeout(function () { URL.revokeObjectURL(blobUrl); }, 5000);
              return;
            } catch (e) {}
          }
          // Fallback to direct media URL if too large for GAS RPC
          var fb = document.createElement("a");
          fb.href = dlInfo.url;
          fb.target = "_blank";
          fb.rel = "noopener noreferrer";
          document.body.appendChild(fb);
          origAnchorClick.call(fb);
          document.body.removeChild(fb);
        })
        .withFailureHandler(function () {
          var fb = document.createElement("a");
          fb.href = dlInfo.url;
          fb.target = "_blank";
          fb.rel = "noopener noreferrer";
          document.body.appendChild(fb);
          origAnchorClick.call(fb);
          document.body.removeChild(fb);
        })
        .gasFetchMediaBase64(dlInfo.url);
      return;
    }
    return origAnchorClick.call(this);
  };
})();
</script>`;

function main() {
  fs.rmSync(tmpDist, { recursive: true, force: true });
  fs.mkdirSync(path.join(root, "gas"), { recursive: true });

  console.log("Building single-file frontend bundle for Google Apps Script...");
  const viteBin = path.join(root, "node_modules", ".bin", "vite");
  execFileSync(viteBin, ["build", "--base=./", "--outDir", ".gas-dist"], {
    cwd: root,
    stdio: "inherit",
  });

  const builtHtmlPath = path.join(tmpDist, "index.html");
  if (!fs.existsSync(builtHtmlPath)) {
    throw new Error("Expected .gas-dist/index.html not found");
  }

  let html = fs.readFileSync(builtHtmlPath, "utf8");

  // Inline local stylesheets
  html = html.replace(
    /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["'](\.\/[^"']+)["'][^>]*>/gi,
    (match, href) => {
      const filePath = path.join(tmpDist, href.replace(/^\.\//, ""));
      if (!fs.existsSync(filePath)) return match;
      const css = fs.readFileSync(filePath, "utf8").replace(/<\/style/gi, "<\\/style");
      return `<style>${css}</style>`;
    }
  );

  // Also handle reversed attribute order (href before rel)
  html = html.replace(
    /<link\b[^>]*href=["'](\.\/[^"']+\.css)["'][^>]*rel=["']stylesheet["'][^>]*>/gi,
    (match, href) => {
      const filePath = path.join(tmpDist, href.replace(/^\.\//, ""));
      if (!fs.existsSync(filePath)) return match;
      const css = fs.readFileSync(filePath, "utf8").replace(/<\/style/gi, "<\\/style");
      return `<style>${css}</style>`;
    }
  );

  // Remove modulepreload hints for now-inlined assets
  html = html.replace(/<link\b[^>]*rel=["']modulepreload["'][^>]*>\s*/gi, "");

  // Inline local JS bundles (escape </script so HTML parser never terminates early)
  html = html.replace(
    /<script\b([^>]*?)src=["'](\.\/[^"']+\.js)["']([^>]*)><\/script>/gi,
    (match, _before, src) => {
      const filePath = path.join(tmpDist, src.replace(/^\.\//, ""));
      if (!fs.existsSync(filePath)) return match;
      const js = fs.readFileSync(filePath, "utf8").replace(/<\/script/gi, "<\\/script");
      return `<script type="module">${js}</script>`;
    }
  );

  // Inject GAS bridge shim right before </head>
  html = html.replace("</head>", `${GAS_RUNTIME_SHIM}\n</head>`);

  fs.writeFileSync(outFile, html, "utf8");
  fs.rmSync(tmpDist, { recursive: true, force: true });

  const sizeKb = Math.round(fs.statSync(outFile).size / 1024);
  console.log(`Generated gas/index.html (${sizeKb} KB) successfully.`);
}

main();
