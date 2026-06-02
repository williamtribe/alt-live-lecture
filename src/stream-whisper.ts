/**
 * Streaming Whisper Module
 *
 * Wraps `whisper-stream` (whisper.cpp) which handles:
 *   - Continuous microphone capture (via SDL2)
 *   - Sliding window transcription (step/length/keep)
 *   - Real-time stdout output
 *
 * This module spawns whisper-stream as a child process and
 * parses its stdout for transcription lines.
 */

import { spawn, type ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { execFile } from "node:child_process";

const execFileAsync = promisify(execFile);

// ── Types ──────────────────────────────────────────────────────────────

export interface StreamWhisperOptions {
  /** Path to the GGML model file */
  modelPath?: string;
  /** Language code (default: "ko") */
  language?: string;
  /** Transcription step in ms - how often to produce output (default: 3000) */
  stepMs?: number;
  /** Audio window length in ms (default: 10000) */
  lengthMs?: number;
  /** Audio to keep from previous step in ms (default: 200) */
  keepMs?: number;
  /** Number of threads (default: 4) */
  threads?: number;
  /** Keep context between chunks for continuity (default: true) */
  keepContext?: boolean;
  /** Path to whisper-stream binary (default: "whisper-stream") */
  binaryPath?: string;
  /** Text output file path (whisper-stream's -f option) */
  outputFile?: string;
  /** Capture device ID (-1 = default) */
  captureDevice?: number;
  /** Voice activity detection threshold (default: 0.35, whisper-stream default is 0.60) */
  vadThreshold?: number;
  /** High-pass frequency cutoff in Hz (default: 80, whisper-stream default is 100) */
  freqThreshold?: number;
  /** Beam size for beam search (-1 = greedy, default: 2) */
  beamSize?: number;
  /** Maximum tokens per audio chunk (default: 32) */
  maxTokens?: number;
}

export interface StreamSegment {
  /** Transcribed text */
  text: string;
  /** Timestamp when this segment was received */
  timestamp: Date;
}

// ── Default Model Discovery ────────────────────────────────────────────

const DEFAULT_MODEL_PATHS = [
  join(homedir(), ".local", "share", "whisper-cpp", "models", "ggml-large-v3-turbo.bin"),
  join(homedir(), ".local", "share", "whisper-cpp", "models", "ggml-large-v3.bin"),
  join(homedir(), ".local", "share", "whisper-cpp", "models", "ggml-medium.bin"),
  join(homedir(), ".local", "share", "whisper-cpp", "models", "ggml-base.bin"),
];

async function commandExists(command: string): Promise<boolean> {
  const locator = process.platform === "win32" ? "where" : "which";

  try {
    const { stdout } = await execFileAsync(locator, [command]);
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}

function findDefaultModel(): string | null {
  for (const p of DEFAULT_MODEL_PATHS) {
    if (existsSync(p)) return p;
  }
  return null;
}

// ── Stream Whisper ─────────────────────────────────────────────────────

export class StreamWhisper extends EventEmitter {
  private process: ChildProcess | null = null;
  private modelPath: string;
  private language: string;
  private stepMs: number;
  private lengthMs: number;
  private keepMs: number;
  private threads: number;
  private keepContext: boolean;
  private binaryPath: string;
  private outputFile?: string;
  private captureDevice: number;
  private vadThreshold: number;
  private freqThreshold: number;
  private beamSize: number;
  private maxTokens: number;
  private isRunning = false;

  constructor(options: StreamWhisperOptions = {}) {
    super();
    this.modelPath = options.modelPath || findDefaultModel() || "";
    this.language = options.language || "ko";
    this.stepMs = options.stepMs ?? 3000;
    this.lengthMs = options.lengthMs ?? 10000;
    this.keepMs = options.keepMs ?? 200;
    this.threads = options.threads ?? 4;
    this.keepContext = options.keepContext ?? true;
    this.binaryPath = options.binaryPath || "whisper-stream";
    this.outputFile = options.outputFile;
    this.captureDevice = options.captureDevice ?? -1;
    this.vadThreshold = options.vadThreshold ?? 0.35;
    this.freqThreshold = options.freqThreshold ?? 80;
    this.beamSize = options.beamSize ?? 2;
    this.maxTokens = options.maxTokens ?? 32;
  }

  /**
   * Check if whisper-stream binary and model are available.
   */
  async check(): Promise<{
    binaryOk: boolean;
    modelOk: boolean;
    modelPath: string;
    error?: string;
  }> {
    let binaryOk = false;
    const modelOk = existsSync(this.modelPath);

    try {
      binaryOk = await commandExists(this.binaryPath);
    } catch {
      binaryOk = false;
    }

    return {
      binaryOk,
      modelOk,
      modelPath: this.modelPath,
      error: !binaryOk
        ? "whisper-stream not found. Install with: brew install whisper-cpp"
        : !modelOk
          ? `Model not found at ${this.modelPath}`
          : undefined,
    };
  }

  /**
   * Start the streaming transcription process.
   *
   * Events:
   *   - 'segment': a new transcription segment { text, timestamp }
   *   - 'started': process started
   *   - 'stopped': process ended
   *   - 'error': an error occurred
   */
  start(): void {
    if (this.isRunning) {
      throw new Error("Already running");
    }

    const args: string[] = [
      "-m", this.modelPath,
      "-l", this.language,
      "-t", String(this.threads),
      "--step", String(this.stepMs),
      "--length", String(this.lengthMs),
      "--keep", String(this.keepMs),
      "-c", String(this.captureDevice),
      "-vth", String(this.vadThreshold),
      "-fth", String(this.freqThreshold),
      "-bs", String(this.beamSize),
      "-mt", String(this.maxTokens),
      "--flash-attn",
    ];

    if (this.keepContext) {
      args.push("--keep-context");
    }

    if (this.outputFile) {
      args.push("-f", this.outputFile);
    }

    this.process = spawn(this.binaryPath, args, {
      stdio: ["ignore", "pipe", "pipe"],
    });

    this.isRunning = true;

    let stdoutBuffer = "";

    this.process.stdout?.on("data", (data: Buffer) => {
      stdoutBuffer += data.toString();

      // Process complete lines
      const lines = stdoutBuffer.split("\n");
      stdoutBuffer = lines.pop() || ""; // keep incomplete line in buffer

      for (const line of lines) {
        const parsed = this.parseLine(line);
        if (parsed) {
          this.emit("segment", parsed);
        }
      }
    });

    this.process.stderr?.on("data", (data: Buffer) => {
      const msg = data.toString();

      // whisper-stream prints init info to stderr - detect when ready
      if (msg.includes("main: processing") || msg.includes("init: found")) {
        this.emit("ready");
      }

      // Forward non-trivial stderr as debug info
      if (
        !msg.includes("ggml_") &&
        !msg.includes("load_backend") &&
        !msg.includes("whisper_") &&
        msg.trim().length > 0
      ) {
        this.emit("debug", msg.trim());
      }
    });

    this.process.on("error", (err) => {
      this.emit(
        "error",
        new Error(`Failed to start whisper-stream: ${err.message}`),
      );
      this.isRunning = false;
    });

    this.process.on("close", (code) => {
      this.isRunning = false;
      this.emit("stopped", code);
    });

    this.emit("started");
  }

  /**
   * Stop the streaming process.
   */
  stop(): void {
    if (!this.isRunning || !this.process) return;

    this.isRunning = false;
    this.process.kill("SIGTERM");
    this.process = null;
  }

  get running(): boolean {
    return this.isRunning;
  }

  /**
   * Parse a line from whisper-stream's stdout.
   *
   * whisper-stream outputs lines like:
   *   [timestamp]  transcribed text here
   *   or just plain text depending on settings
   */
  private parseLine(line: string): StreamSegment | null {
    const trimmed = line.trim();
    if (!trimmed) return null;

    // Skip lines that are clearly not transcription
    if (
      trimmed.startsWith("whisper_") ||
      trimmed.startsWith("ggml_") ||
      trimmed.startsWith("load_") ||
      trimmed.startsWith("main:") ||
      trimmed.startsWith("init:")
    ) {
      return null;
    }

    // whisper-stream format: "[HH:MM:SS.mmm --> HH:MM:SS.mmm]  text"
    const timestampMatch = trimmed.match(
      /^\[[\d:.]+\s*-->\s*[\d:.]+\]\s*(.+)$/,
    );

    const text = timestampMatch ? timestampMatch[1].trim() : trimmed;

    // Skip empty or noise results
    if (!text || text === "[BLANK_AUDIO]" || text === "(silence)") {
      return null;
    }

    return {
      text,
      timestamp: new Date(),
    };
  }
}
