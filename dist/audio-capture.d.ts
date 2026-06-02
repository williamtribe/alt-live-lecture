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
export declare class AudioCapture extends EventEmitter {
    private process;
    private buffer;
    private bufferSize;
    private chunkDuration;
    private sampleRate;
    private bytesPerChunk;
    private recorder;
    private chunkStartTime;
    private isRecording;
    constructor(options?: AudioCaptureOptions);
    /**
     * Start recording from the default microphone.
     * Emits 'chunk' events with AudioChunk data every chunkDuration seconds.
     */
    start(): void;
    /**
     * Stop recording.
     */
    stop(): void;
    /**
     * Flush accumulated buffer as a single AudioChunk.
     */
    private flushChunk;
    get recording(): boolean;
}
//# sourceMappingURL=audio-capture.d.ts.map