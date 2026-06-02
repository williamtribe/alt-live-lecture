/**
 * Local Whisper Transcription Module
 *
 * Uses whisper-cli (whisper.cpp) to transcribe audio chunks locally.
 * Optimized for Apple Silicon (Metal acceleration).
 *
 * Flow:
 *   Float32Array → WAV file (temp) → whisper-cli → JSON result → parsed text
 */

import { execFile } from "node:child_process";
import { writeFile, readFile, unlink, mkdir } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { existsSync } from "node:fs";

const execFileAsync = promisify(execFile);

// ── Types ──────────────────────────────────────────────────────────────

export interface LocalWhisperOptions {
  /** Path to the GGML model file */
  modelPath?: string;
  /** Language code (default: "ko") */
  language?: string;
  /** Number of threads (default: 4) */
  threads?: number;
  /** Path to whisper-cli binary (default: "whisper-cli") */
  binaryPath?: string;
  /** Enable flash attention (default: true) */
  flashAttn?: boolean;
}

export interface TranscribeResult {
  text: string;
  segments: Array<{
    text: string;
    start: number;
    end: number;
  }>;
}

// ── Default Model Path ─────────────────────────────────────────────────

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

// ── WAV Writer ─────────────────────────────────────────────────────────

/**
 * Write a Float32Array as a 16-bit PCM WAV file.
 * whisper-cli expects WAV input.
 */
function float32ToWavBuffer(
  samples: Float32Array,
  sampleRate: number = 16000,
): Buffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const dataLength = samples.length * bytesPerSample;
  const headerLength = 44;
  const totalLength = headerLength + dataLength;

  const buffer = Buffer.alloc(totalLength);

  // RIFF header
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(totalLength - 8, 4);
  buffer.write("WAVE", 8);

  // fmt sub-chunk
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16); // sub-chunk size
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * numChannels * bytesPerSample, 28); // byte rate
  buffer.writeUInt16LE(numChannels * bytesPerSample, 32); // block align
  buffer.writeUInt16LE(bitsPerSample, 34);

  // data sub-chunk
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataLength, 40);

  // Convert float32 samples to int16
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    const val = s < 0 ? s * 32768 : s * 32767;
    buffer.writeInt16LE(Math.round(val), headerLength + i * 2);
  }

  return buffer;
}

// ── Local Whisper Transcriber ──────────────────────────────────────────

export class LocalWhisper {
  private modelPath: string;
  private language: string;
  private threads: number;
  private binaryPath: string;
  private flashAttn: boolean;
  private tempDir: string;
  private counter = 0;

  constructor(options: LocalWhisperOptions = {}) {
    this.modelPath = options.modelPath || findDefaultModel() || "";
    this.language = options.language || "ko";
    this.threads = options.threads || 4;
    this.binaryPath = options.binaryPath || "whisper-cli";
    this.flashAttn = options.flashAttn ?? true;
    this.tempDir = join(tmpdir(), "alt-live-lecture");
  }

  /**
   * Check if whisper-cli is available and model exists.
   */
  async check(): Promise<{
    binaryOk: boolean;
    modelOk: boolean;
    modelPath: string;
    error?: string;
  }> {
    let binaryOk = false;
    let modelOk = false;

    try {
      await execFileAsync(this.binaryPath, ["--help"], {
        timeout: 5000,
      });
      binaryOk = true;
    } catch {
      // whisper-cli --help exits with non-zero but that's ok if it produced output
      binaryOk = true;
    }

    // Actually verify by checking if the binary exists
    try {
      binaryOk = await commandExists(this.binaryPath);
    } catch {
      binaryOk = false;
    }

    modelOk = existsSync(this.modelPath);

    return {
      binaryOk,
      modelOk,
      modelPath: this.modelPath,
      error: !binaryOk
        ? "whisper-cli not found. Install with: brew install whisper-cpp"
        : !modelOk
          ? `Model not found at ${this.modelPath}. Download from: https://huggingface.co/ggerganov/whisper.cpp`
          : undefined,
    };
  }

  /**
   * Transcribe a Float32Array audio chunk.
   */
  async transcribe(
    samples: Float32Array,
    sampleRate: number = 16000,
    prompt?: string,
  ): Promise<TranscribeResult> {
    // Ensure temp directory exists
    await mkdir(this.tempDir, { recursive: true });

    const id = ++this.counter;
    const wavPath = join(this.tempDir, `chunk-${id}.wav`);
    const jsonBasePath = join(this.tempDir, `chunk-${id}`);
    const jsonPath = `${jsonBasePath}.json`;

    try {
      // Write WAV file
      const wavBuffer = float32ToWavBuffer(samples, sampleRate);
      await writeFile(wavPath, wavBuffer);

      // Build arguments
      const args: string[] = [
        "-m", this.modelPath,
        "-f", wavPath,
        "-l", this.language,
        "-t", String(this.threads),
        "-oj",                    // JSON output
        "-of", jsonBasePath,      // output file base
        "-np",                    // no prints (quiet)
        "--no-timestamps",        // we handle timestamps ourselves
      ];

      if (this.flashAttn) {
        args.push("-fa");
      }

      if (prompt) {
        args.push("--prompt", prompt);
      }

      // Run whisper-cli
      await execFileAsync(this.binaryPath, args, {
        timeout: 30000, // 30s timeout for safety
        maxBuffer: 10 * 1024 * 1024,
      });

      // Parse JSON output
      const jsonContent = await readFile(jsonPath, "utf-8");
      const parsed = JSON.parse(jsonContent);

      // whisper.cpp JSON format has a "transcription" array
      const segments: Array<{ text: string; start: number; end: number }> = [];
      let fullText = "";

      if (parsed.transcription && Array.isArray(parsed.transcription)) {
        for (const seg of parsed.transcription) {
          const text = (seg.text || "").trim();
          if (text) {
            segments.push({
              text,
              start: parseTimestamp(seg.timestamps?.from || "00:00:00,000"),
              end: parseTimestamp(seg.timestamps?.to || "00:00:00,000"),
            });
            fullText += (fullText ? " " : "") + text;
          }
        }
      }

      return { text: fullText, segments };
    } finally {
      // Cleanup temp files
      await cleanup(wavPath);
      await cleanup(jsonPath);
    }
  }
}

// ── Helpers ────────────────────────────────────────────────────────────

function parseTimestamp(ts: string): number {
  // Format: "HH:MM:SS,mmm" or "HH:MM:SS.mmm"
  const parts = ts.replace(",", ".").split(":");
  if (parts.length === 3) {
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    const s = parseFloat(parts[2]);
    return h * 3600 + m * 60 + s;
  }
  return 0;
}

async function cleanup(path: string): Promise<void> {
  try {
    await unlink(path);
  } catch {
    // ignore
  }
}
