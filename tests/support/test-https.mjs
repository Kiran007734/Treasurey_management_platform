// WebKit requires HTTPS to use production Secure cookies on loopback.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { once } from "node:events";
import { request } from "node:http";
import { createServer } from "node:https";
import { setDefaultCACertificates, getCACertificates } from "node:tls";

export async function startTls(dir, port) {
  const openssl =
    process.platform === "win32"
      ? join(process.env.ProgramFiles, "Git/usr/bin/openssl.exe")
      : "openssl";
  const key = join(dir, "key.pem"),
    crt = join(dir, "cert.pem");
  execFileSync(
    openssl,
    [
      "req",
      "-newkey",
      "rsa:2048",
      "-x509",
      "-days",
      "1",
      "-nodes",
      "-subj",
      "/CN=127.0.0.1",
      "-addext",
      "subjectAltName=IP:127.0.0.1",
      "-keyout",
      key,
      "-out",
      crt,
    ],
    { windowsHide: true, stdio: "ignore" },
  );
  const cert = readFileSync(crt, "utf8");
  setDefaultCACertificates([...getCACertificates("default"), cert]);
  const server = createServer({ key: readFileSync(key), cert }, (req, res) => {
    if (req.headers.host !== "127.0.0.1:" + server.address().port) {
      res.writeHead(400).end();
      return;
    }
    const next = request(
      {
        hostname: "127.0.0.1",
        port,
        method: req.method,
        path: req.url,
        headers: {
          ...req.headers,
          "x-forwarded-proto": "https",
          "x-forwarded-host": req.headers.host,
        },
      },
      (up) => {
        res.writeHead(up.statusCode, up.headers);
        up.pipe(res);
      },
    );
    next.on("error", () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    res.on("close", () => next.destroy());
    req.pipe(next);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server;
}
