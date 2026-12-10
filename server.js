const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const webRoot = path.join(__dirname, "WEBE");
const dataFile = path.join(webRoot, "emails.json");
const port = Number(process.env.PORT) || 3000;
const mimeTypes = {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
};

function sendJson(response, statusCode, data) {
    response.writeHead(statusCode, {
        "Cache-Control": "no-store",
        "Content-Type": "application/json; charset=utf-8",
    });
    response.end(JSON.stringify(data));
}

function readEmails() {
    const emails = JSON.parse(fs.readFileSync(dataFile, "utf8"));
    if (!Array.isArray(emails)) {
        throw new Error("Soubor emails.json musí obsahovat pole e-mailů.");
    }
    return emails;
}

function saveEmails(emails) {
    fs.writeFileSync(dataFile, `${JSON.stringify(emails, null, 2)}\n`, "utf8");
}

function readRequestBody(request) {
    return new Promise((resolve, reject) => {
        let body = "";
        let tooLarge = false;

        request.setEncoding("utf8");
        request.on("data", (chunk) => {
            if (tooLarge) {
                return;
            }
            body += chunk;
            if (Buffer.byteLength(body, "utf8") > 4096) {
                tooLarge = true;
                body = "";
            }
        });
        request.on("end", () => {
            if (tooLarge) {
                reject(Object.assign(new Error("Požadavek je příliš velký."), { statusCode: 413 }));
                return;
            }
            resolve(body);
        });
        request.on("error", reject);
    });
}

async function handleApi(request, response, pathname) {
    if (pathname === "/api/emails" && request.method === "GET") {
        sendJson(response, 200, readEmails());
        return;
    }

    if (pathname === "/api/emails" && request.method === "POST") {
        let payload;
        try {
            payload = JSON.parse(await readRequestBody(request));
        } catch (error) {
            sendJson(response, error.statusCode || 400, {
                error: error.statusCode ? error.message : "Požadavek musí obsahovat platný JSON.",
            });
            return;
        }

        const email = payload && typeof payload.email === "string" ? payload.email.trim() : "";
        if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            sendJson(response, 400, { error: "Zadejte platnou e-mailovou adresu." });
            return;
        }

        const emails = readEmails();
        if (emails.some((entry) => entry.email.toLowerCase() === email.toLowerCase())) {
            sendJson(response, 409, { error: "Tento e-mail už je uložený." });
            return;
        }

        const entry = { id: randomUUID(), email };
        emails.push(entry);
        saveEmails(emails);
        sendJson(response, 201, entry);
        return;
    }

    const deleteMatch = pathname.match(/^\/api\/emails\/([0-9a-f-]+)$/i);
    if (deleteMatch && request.method === "DELETE") {
        const emails = readEmails();
        const remaining = emails.filter((entry) => entry.id !== deleteMatch[1]);
        if (remaining.length === emails.length) {
            sendJson(response, 404, { error: "E-mail nebyl nalezen." });
            return;
        }

        saveEmails(remaining);
        sendJson(response, 200, { deleted: true });
        return;
    }

    if (pathname.startsWith("/api/")) {
        sendJson(response, 405, { error: "Tato operace není podporována." });
        return;
    }

    await serveStatic(request, response, pathname);
}

async function serveStatic(request, response, pathname) {
    if (request.method !== "GET" && request.method !== "HEAD") {
        sendJson(response, 405, { error: "Tato metoda není podporována." });
        return;
    }

    let decodedPath;
    try {
        decodedPath = decodeURIComponent(pathname);
    } catch {
        sendJson(response, 400, { error: "Neplatná cesta." });
        return;
    }

    const relativePath = decodedPath === "/" ? "index.html" : decodedPath.replace(/^[/\\]+/, "");
    const filePath = path.resolve(webRoot, relativePath);
    if (filePath !== webRoot && !filePath.startsWith(`${webRoot}${path.sep}`)) {
        sendJson(response, 403, { error: "Přístup odepřen." });
        return;
    }
    if (filePath === dataFile) {
        sendJson(response, 404, { error: "Soubor nebyl nalezen." });
        return;
    }

    try {
        const content = await fs.promises.readFile(filePath);
        response.writeHead(200, {
            "Content-Type": mimeTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream",
        });
        response.end(request.method === "HEAD" ? undefined : content);
    } catch (error) {
        if (error.code === "ENOENT" || error.code === "EISDIR") {
            sendJson(response, 404, { error: "Soubor nebyl nalezen." });
            return;
        }
        console.error("Nepodařilo se načíst soubor:", error);
        sendJson(response, 500, { error: "Soubor se nepodařilo načíst." });
    }
}

const server = http.createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    handleApi(request, response, url.pathname).catch((error) => {
        console.error("Chyba při zpracování požadavku:", error);
        if (!response.headersSent) {
            sendJson(response, 500, { error: "Požadavek se nepodařilo zpracovat." });
        } else {
            response.destroy();
        }
    });
});

server.listen(port, "127.0.0.1", () => {
    console.log(`Web běží na http://127.0.0.1:${port}`);
});
