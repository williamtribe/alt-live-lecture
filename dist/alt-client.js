/**
 * Alt Local HTTP API Client
 *
 * Handles port discovery, authentication, and all API calls to Alt.
 */
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
// ── Token Discovery ────────────────────────────────────────────────────
function getAltUserDataPath() {
    const platform = process.platform;
    const home = homedir();
    if (platform === "darwin") {
        return join(home, "Library", "Application Support", "Alt");
    }
    else if (platform === "win32") {
        return join(process.env.APPDATA || join(home, "AppData", "Roaming"), "Alt");
    }
    else {
        return join(home, ".config", "Alt");
    }
}
export async function readTokenFromFile() {
    try {
        const tokenPath = join(getAltUserDataPath(), "http-server-token");
        const token = await readFile(tokenPath, "utf-8");
        return token.trim();
    }
    catch {
        return null;
    }
}
// ── Port Discovery ─────────────────────────────────────────────────────
const PORT_START = 45623;
const PORT_END = 45632;
async function probePort(port) {
    try {
        const res = await fetch(`http://127.0.0.1:${port}/api/status`, {
            signal: AbortSignal.timeout(1000),
        });
        const json = (await res.json());
        return json.ok === true;
    }
    catch {
        return false;
    }
}
export async function discoverPort() {
    for (let port = PORT_START; port <= PORT_END; port++) {
        if (await probePort(port)) {
            return port;
        }
    }
    return null;
}
// ── Client ─────────────────────────────────────────────────────────────
export class AltClient {
    baseUrl;
    token;
    constructor(port, token) {
        this.baseUrl = `http://127.0.0.1:${port}`;
        this.token = token;
    }
    static async create(token, port) {
        const resolvedToken = token || (await readTokenFromFile());
        if (!resolvedToken) {
            throw new Error("Alt token not found. Set ALT_TOKEN env or ensure Alt is running.");
        }
        const resolvedPort = port || (await discoverPort());
        if (!resolvedPort) {
            throw new Error("Alt server not found on ports 45623-45632. Is Alt running?");
        }
        return new AltClient(resolvedPort, resolvedToken);
    }
    async request(path, init = {}) {
        const res = await fetch(`${this.baseUrl}${path}`, {
            ...init,
            headers: {
                Authorization: `Bearer ${this.token}`,
                "Content-Type": "application/json",
                ...(init.headers ?? {}),
            },
        });
        const json = (await res.json());
        if (!json.ok) {
            throw new Error(json.error);
        }
        return json.data;
    }
    // ── Status ───────────────────────────────────────────────────────
    async getStatus() {
        return this.request("/api/status");
    }
    // ── Transcription ────────────────────────────────────────────────
    async getTranscribeStatus() {
        return this.request("/api/transcribe/status");
    }
    /**
     * Send raw PCM audio (Float32Array) for transcription.
     * The audio must be base64-encoded Float32Array buffer.
     */
    async transcribe(audioBuffer, language = "ko", prompt) {
        // Convert Float32Array to base64
        const uint8 = new Uint8Array(audioBuffer.buffer);
        const base64 = Buffer.from(uint8).toString("base64");
        return this.request("/api/transcribe", {
            method: "POST",
            body: JSON.stringify({
                audio: base64,
                language,
                ...(prompt ? { prompt } : {}),
            }),
        });
    }
    // ── Lecture Notes ────────────────────────────────────────────────
    async getLectureNotes() {
        return this.request("/api/lectureNotes");
    }
    async getLectureNote(id) {
        return this.request(`/api/lectureNotes/${id}`);
    }
    async getLectureNoteWithComponents(id) {
        return this.request(`/api/lectureNotes/${id}/components`);
    }
    async searchLectureNotes(query) {
        return this.request(`/api/lectureNotes/search?q=${encodeURIComponent(query)}`);
    }
    async getRecentLectureNotes(limit = 10) {
        return this.request(`/api/lectureNotes/recent?limit=${limit}`);
    }
    async getLectureNoteStats() {
        return this.request(`/api/lectureNotes/stats`);
    }
    async createLectureNote(data) {
        return this.request("/api/lectureNotes", {
            method: "POST",
            body: JSON.stringify(data),
        });
    }
    async updateLectureNote(id, data) {
        return this.request(`/api/lectureNotes/${id}`, {
            method: "PATCH",
            body: JSON.stringify(data),
        });
    }
    // ── Note Components ──────────────────────────────────────────────
    async getNoteComponents(noteId) {
        return this.request(`/api/noteComponents/note/${noteId}`);
    }
    async createNoteComponent(data) {
        return this.request("/api/noteComponents", {
            method: "POST",
            body: JSON.stringify(data),
        });
    }
    async updateNoteComponent(id, data) {
        return this.request(`/api/noteComponents/${id}`, {
            method: "PATCH",
            body: JSON.stringify(data),
        });
    }
    // ── Folders ──────────────────────────────────────────────────────
    async getFolderTree() {
        return this.request("/api/folders/tree");
    }
    // ── SSE Events ───────────────────────────────────────────────────
    async *streamEvents() {
        const res = await fetch(`${this.baseUrl}/api/events`, {
            headers: {
                Authorization: `Bearer ${this.token}`,
            },
        });
        if (!res.body) {
            throw new Error("No response body for SSE stream");
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let currentEvent = "message";
        while (true) {
            const { done, value } = await reader.read();
            if (done)
                break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() || "";
            for (const line of lines) {
                if (line.startsWith("event:")) {
                    currentEvent = line.slice(6).trim();
                }
                else if (line.startsWith("data:")) {
                    const data = line.slice(5).trim();
                    yield { event: currentEvent, data };
                    currentEvent = "message";
                }
            }
        }
    }
}
//# sourceMappingURL=alt-client.js.map