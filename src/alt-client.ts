/**
 * Alt Local HTTP API Client
 *
 * Handles port discovery, authentication, and all API calls to Alt.
 */

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

// ── Types ──────────────────────────────────────────────────────────────

export interface AltResponse<T> {
  ok: true;
  data: T;
}

export interface AltError {
  ok: false;
  error: string;
}

export type AltResult<T> = AltResponse<T> | AltError;

export interface StatusData {
  ok: boolean;
  version: string;
  platform: string;
  uptime: number;
}

export interface LectureNote {
  id: number;
  folder_id: number | null;
  title: string;
  lecture_date: string;
  status: string;
  created_at?: string;
  updated_at?: string;
}

export interface NoteComponent {
  id: number;
  note_id: number;
  component_type: string;
  title: string;
  content_text: string;
  created_at?: string;
  updated_at?: string;
}

export interface TranscribeResult {
  text: string;
  segments: Array<{
    text: string;
    start: number;
    end: number;
  }>;
}

export interface TranscribeStatus {
  ready: boolean;
}

// ── Token Discovery ────────────────────────────────────────────────────

function getAltUserDataPath(): string {
  const platform = process.platform;
  const home = homedir();

  if (platform === "darwin") {
    return join(home, "Library", "Application Support", "Alt");
  } else if (platform === "win32") {
    return join(process.env.APPDATA || join(home, "AppData", "Roaming"), "Alt");
  } else {
    return join(home, ".config", "Alt");
  }
}

export async function readTokenFromFile(): Promise<string | null> {
  try {
    const tokenPath = join(getAltUserDataPath(), "http-server-token");
    const token = await readFile(tokenPath, "utf-8");
    return token.trim();
  } catch {
    return null;
  }
}

// ── Port Discovery ─────────────────────────────────────────────────────

const PORT_START = 45623;
const PORT_END = 45632;

async function probePort(port: number): Promise<boolean> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/status`, {
      signal: AbortSignal.timeout(1000),
    });
    const json = (await res.json()) as AltResult<StatusData>;
    return json.ok === true;
  } catch {
    return false;
  }
}

export async function discoverPort(): Promise<number | null> {
  for (let port = PORT_START; port <= PORT_END; port++) {
    if (await probePort(port)) {
      return port;
    }
  }
  return null;
}

// ── Client ─────────────────────────────────────────────────────────────

export class AltClient {
  private baseUrl: string;
  private token: string;

  constructor(port: number, token: string) {
    this.baseUrl = `http://127.0.0.1:${port}`;
    this.token = token;
  }

  static async create(
    token?: string,
    port?: number,
  ): Promise<AltClient> {
    const resolvedToken = token || (await readTokenFromFile());
    if (!resolvedToken) {
      throw new Error(
        "Alt token not found. Set ALT_TOKEN env or ensure Alt is running.",
      );
    }

    const resolvedPort = port || (await discoverPort());
    if (!resolvedPort) {
      throw new Error(
        "Alt server not found on ports 45623-45632. Is Alt running?",
      );
    }

    return new AltClient(resolvedPort, resolvedToken);
  }

  private async request<T>(
    path: string,
    init: RequestInit = {},
  ): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
        ...(init.headers as Record<string, string> ?? {}),
      },
    });

    const json = (await res.json()) as AltResult<T>;
    if (!json.ok) {
      throw new Error((json as AltError).error);
    }
    return json.data;
  }

  // ── Status ───────────────────────────────────────────────────────

  async getStatus(): Promise<StatusData> {
    return this.request<StatusData>("/api/status");
  }

  // ── Transcription ────────────────────────────────────────────────

  async getTranscribeStatus(): Promise<TranscribeStatus> {
    return this.request<TranscribeStatus>("/api/transcribe/status");
  }

  /**
   * Send raw PCM audio (Float32Array) for transcription.
   * The audio must be base64-encoded Float32Array buffer.
   */
  async transcribe(
    audioBuffer: Float32Array,
    language: string = "ko",
    prompt?: string,
  ): Promise<TranscribeResult> {
    // Convert Float32Array to base64
    const uint8 = new Uint8Array(audioBuffer.buffer);
    const base64 = Buffer.from(uint8).toString("base64");

    return this.request<TranscribeResult>("/api/transcribe", {
      method: "POST",
      body: JSON.stringify({
        audio: base64,
        language,
        ...(prompt ? { prompt } : {}),
      }),
    });
  }

  // ── Lecture Notes ────────────────────────────────────────────────

  async getLectureNotes(): Promise<LectureNote[]> {
    return this.request<LectureNote[]>("/api/lectureNotes");
  }

  async getLectureNote(id: number): Promise<LectureNote | null> {
    return this.request<LectureNote | null>(`/api/lectureNotes/${id}`);
  }

  async getLectureNoteWithComponents(
    id: number,
  ): Promise<{ note: LectureNote; components: NoteComponent[] }> {
    return this.request(`/api/lectureNotes/${id}/components`);
  }

  async searchLectureNotes(query: string): Promise<LectureNote[]> {
    return this.request<LectureNote[]>(
      `/api/lectureNotes/search?q=${encodeURIComponent(query)}`,
    );
  }

  async getRecentLectureNotes(limit: number = 10): Promise<LectureNote[]> {
    return this.request<LectureNote[]>(
      `/api/lectureNotes/recent?limit=${limit}`,
    );
  }

  async getLectureNoteStats(): Promise<Record<string, unknown>> {
    return this.request(`/api/lectureNotes/stats`);
  }

  async createLectureNote(data: {
    folder_id?: number | null;
    title: string;
    lecture_date?: string;
    status?: string;
  }): Promise<LectureNote> {
    return this.request<LectureNote>("/api/lectureNotes", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateLectureNote(
    id: number,
    data: Partial<LectureNote>,
  ): Promise<LectureNote> {
    return this.request<LectureNote>(`/api/lectureNotes/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  // ── Note Components ──────────────────────────────────────────────

  async getNoteComponents(noteId: number): Promise<NoteComponent[]> {
    return this.request<NoteComponent[]>(
      `/api/noteComponents/note/${noteId}`,
    );
  }

  async createNoteComponent(data: {
    note_id: number;
    component_type: string;
    title: string;
    content_text: string;
  }): Promise<NoteComponent> {
    return this.request<NoteComponent>("/api/noteComponents", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async updateNoteComponent(
    id: number,
    data: Partial<NoteComponent>,
  ): Promise<NoteComponent> {
    return this.request<NoteComponent>(`/api/noteComponents/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  }

  // ── Folders ──────────────────────────────────────────────────────

  async getFolderTree(): Promise<unknown> {
    return this.request("/api/folders/tree");
  }

  // ── SSE Events ───────────────────────────────────────────────────

  async *streamEvents(): AsyncGenerator<{ event: string; data: string }> {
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
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        if (line.startsWith("event:")) {
          currentEvent = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          const data = line.slice(5).trim();
          yield { event: currentEvent, data };
          currentEvent = "message";
        }
      }
    }
  }
}
