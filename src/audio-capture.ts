/**
 * Audio Capture Module
 *
 * Records audio from the microphone using macOS `rec` (SoX) command,
 * buffers it in chunks, and converts to Float32Array for Alt's transcription API.
 *
 * Requires SoX to be installed: `brew install sox`
 *
 * Alternative: uses `node-record-lpcm16` which wraps SoX/arecord.
 */

import { spawn, type ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";

export interface AudioCaptureOptions {
  /** Chunk duration in seconds (default: 10) */
  chunkDuration?: number;
  /** Sample rate in Hz (default: 16000) */
  sampleRate?: number;
  /** Recording tool: 'sox' or 'rec' (default: 'rec') */
  recorder?: "sox" | "rec";
}

export interface AudioChunk {
  /** Float32Array of PCM samples */
  samples: Float32Array;
  /** Timestamp when this chunk started */
  startTime: Date;
  /** Duration in seconds */
  duration: number;
}

export class AudioCapture extends EventEmitter {
  private process: ChildProcess | null = null;
  private buffer: Buffer[] = [];
  private bufferSize = 0;
  private chunkDuration: number;
  private sampleRate: number;
  private bytesPerChunk: number;
  private recorder: string;
  private chunkStartTime: Date = new Date();
  private isRecording = false;

  constructor(options: AudioCaptureOptions = {}) {
    super();
    this.chunkDuration = options.chunkDuration ?? 10;
    this.sampleRate = options.sampleRate ?? 16000;
    this.recorder = options.recorder ?? "rec";

    // 16-bit PCM = 2 bytes per sample
    this.bytesPerChunk = this.sampleRate * 2 * this.chunkDuration;
  }

  /**
   * Start recording from the default microphone.
   * Emits 'chunk' events with AudioChunk data every chunkDuration seconds.
   */
  start(): void {
    if (this.isRecording) {
      throw new Error("Already recording");
    }

    this.isRecording = true;
    this.chunkStartTime = new Date();
    this.buffer = [];
    this.bufferSize = 0;

    // Use `rec` (part of SoX) to record raw PCM from the mic
    // Output: signed 16-bit little-endian, mono, 16kHz
    const args = [
      "-q",           // quiet (no progress)
      "-t", "raw",    // raw PCM output
      "-b", "16",     // 16-bit
      "-e", "signed", // signed integer
      "-c", "1",      // mono
      "-r", String(this.sampleRate),
      "-",            // output to stdout
    ];

    this.process = spawn(this.recorder, args, {
      stdio: ["ignore", "pipe", "pipe"],
    });

    this.process.stdout?.on("data", (data: Buffer) => {
      this.buffer.push(data);
      this.bufferSize += data.length;

      // Check if we have enough data for a chunk
      while (this.bufferSize >= this.bytesPerChunk) {
        this.flushChunk();
      }
    });

    this.process.stderr?.on("data", (data: Buffer) => {
      const msg = data.toString().trim();
      if (msg) {
        this.emit("error", new Error(`Recorder stderr: ${msg}`));
      }
    });

    this.process.on("error", (err) => {
      this.emit(
        "error",
        new Error(
          `Failed to start recorder. Is SoX installed? (brew install sox)\n${err.message}`,
        ),
      );
      this.isRecording = false;
    });

    this.process.on("close", (code) => {
      if (this.isRecording) {
        // Flush remaining buffer
        if (this.bufferSize > 0) {
          this.flushChunk();
        }
        this.isRecording = false;
        this.emit("stopped", code);
      }
    });

    this.emit("started");
  }

  /**
   * Stop recording.
   */
  stop(): void {
    if (!this.isRecording) return;

    this.isRecording = false;

    if (this.process) {
      this.process.kill("SIGTERM");
      this.process = null;
    }

    // Flush remaining buffer
    if (this.bufferSize > 0) {
      this.flushChunk();
    }

    this.emit("stopped", 0);
  }

  /**
   * Flush accumulated buffer as a single AudioChunk.
   */
  private flushChunk(): void {
    const totalBuf = Buffer.concat(this.buffer);

    // Take exactly one chunk's worth (or whatever is left)
    const takeBytes = Math.min(totalBuf.length, this.bytesPerChunk);
    const chunkBuf = totalBuf.subarray(0, takeBytes);
    const remaining = totalBuf.subarray(takeBytes);

    // Reset buffer with remaining data
    this.buffer = remaining.length > 0 ? [remaining] : [];
    this.bufferSize = remaining.length;

    // Convert 16-bit signed PCM to Float32Array
    const samples = pcm16ToFloat32(chunkBuf);
    const duration = samples.length / this.sampleRate;

    const chunk: AudioChunk = {
      samples,
      startTime: this.chunkStartTime,
      duration,
    };

    // Next chunk starts now
    this.chunkStartTime = new Date();

    this.emit("chunk", chunk);
  }

  get recording(): boolean {
    return this.isRecording;
  }
}

/**
 * Convert 16-bit signed PCM (little-endian) buffer to Float32Array.
 * Values are normalized to [-1.0, 1.0].
 */
function pcm16ToFloat32(pcmBuffer: Buffer): Float32Array {
  const numSamples = Math.floor(pcmBuffer.length / 2);
  const float32 = new Float32Array(numSamples);

  for (let i = 0; i < numSamples; i++) {
    // Read signed 16-bit little-endian
    const sample = pcmBuffer.readInt16LE(i * 2);
    // Normalize to [-1.0, 1.0]
    float32[i] = sample / 32768;
  }

  return float32;
}
