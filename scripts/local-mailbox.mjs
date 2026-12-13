import { SMTPServer } from "smtp-server";
import { simpleParser } from "mailparser";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { mkdir, writeFile, readdir, readFile, stat } from "node:fs/promises";

const directory = join(process.env.LOCALAPPDATA, "FlowTreasuryLocal", "inbox");
await mkdir(directory, { recursive: true });
const smtp = new SMTPServer({
  disabledCommands: ["AUTH", "STARTTLS"],
  size: 1024 * 1024,
  onData(stream, session, done) {
    simpleParser(stream).then(async message => {
      if (stream.sizeExceeded) throw new Error("Message too large");
      const id = randomUUID();
      const content = [
        "To: " + session.envelope.rcptTo.map(r => r.address).join(", "),
        "Subject: " + message.subject, "", message.text || message.html || "",
      ].join("\n");
      await writeFile(join(directory, id + ".txt"), content, { flag: "wx", mode: 0o600 });
      await writeFile(join(directory, id + ".json"), JSON.stringify({
        from: message.from?.text || "", to: session.envelope.rcptTo.map(r => r.address).join(", "),
        subject: message.subject || "(No subject)", text: message.text || "",
        html: message.html || "", received: new Date().toISOString(),
        attachments: message.attachments.map(a => ({ filename: a.filename || "attachment", contentType: a.contentType, content: a.content.toString("base64") }))
      }), { flag: "wx", mode: 0o600 });
    }).then(() => done(), () => done(new Error("Capture failed")));
  },
});
smtp.listen(1025, "127.0.0.1");
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-src 'self'; base-uri 'none'; frame-ancestors 'none'");
  if (!["localhost:8025", "127.0.0.1:8025"].includes(req.headers.host) || req.method !== "GET") {
    res.writeHead(403).end(); return;
  }
  try {
    if (req.url === "/") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(await readFile(new URL("./local-mailbox.html", import.meta.url)));
    } else if (req.url === "/mailbox.js") {
      res.setHeader("Content-Type", "application/javascript; charset=utf-8");
      res.end(await readFile(new URL("./local-mailbox-ui.js", import.meta.url)));
    } else if (req.url === "/api/messages") {
      const files = (await readdir(directory)).filter(name => /^[a-f0-9-]{36}\.txt$/.test(name));
      const messages = await Promise.all(files.map(async name => {
        const id = name.slice(0, -4);
        const file = join(directory, name);
        const text = await readFile(file, "utf8");
        let message;
        try { message = JSON.parse(await readFile(join(directory, id + ".json"), "utf8")); }
        catch {
          const [to, subject, ...body] = text.split("\n");
          message = { to: to.slice(4), subject: subject?.slice(9) || "(No subject)", text: body.join("\n").trim(), from: "", attachments: [] };
        }
        return { ...message, id, received: message.received || (await stat(file)).mtime.toISOString() };
      }));
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify(messages.sort((a,b) => b.received.localeCompare(a.received))));
    } else if (/^\/[a-f0-9-]{36}\.txt$/.test(req.url)) {
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.end(await readFile(join(directory, req.url.slice(1))));
    } else res.writeHead(404).end();
  } catch { res.writeHead(500).end(); }
}).listen(8025, "127.0.0.1");
