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
import { EventEmitter } from "node:events";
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
export declare class StreamWhisper extends EventEmitter {
    private process;
    private modelPath;
    private language;
    private stepMs;
    private lengthMs;
    private keepMs;
    private threads;
    private keepContext;
    private binaryPath;
    private outputFile?;
    private captureDevice;
    private vadThreshold;
    private freqThreshold;
    private beamSize;
    private maxTokens;
    private isRunning;
    constructor(options?: StreamWhisperOptions);
    /**
     * Check if whisper-stream binary and model are available.
     */
    check(): Promise<{
        binaryOk: boolean;
        modelOk: boolean;
        modelPath: string;
        error?: string;
    }>;
    /**
     * Start the streaming transcription process.
     *
     * Events:
     *   - 'segment': a new transcription segment { text, timestamp }
     *   - 'started': process started
     *   - 'stopped': process ended
     *   - 'error': an error occurred
     */
    start(): void;
    /**
     * Stop the streaming process.
     */
    stop(): void;
    get running(): boolean;
    /**
     * Parse a line from whisper-stream's stdout.
     *
     * whisper-stream outputs lines like:
     *   [timestamp]  transcribed text here
     *   or just plain text depending on settings
     */
    private parseLine;
}
//# sourceMappingURL=stream-whisper.d.ts.map