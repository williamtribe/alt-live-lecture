/**
 * Local Whisper Transcription Module
 *
 * Uses whisper-cli (whisper.cpp) to transcribe audio chunks locally.
 * Optimized for Apple Silicon (Metal acceleration).
 *
 * Flow:
 *   Float32Array → WAV file (temp) → whisper-cli → JSON result → parsed text
 */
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
export declare class LocalWhisper {
    private modelPath;
    private language;
    private threads;
    private binaryPath;
    private flashAttn;
    private tempDir;
    private counter;
    constructor(options?: LocalWhisperOptions);
    /**
     * Check if whisper-cli is available and model exists.
     */
    check(): Promise<{
        binaryOk: boolean;
        modelOk: boolean;
        modelPath: string;
        error?: string;
    }>;
    /**
     * Transcribe a Float32Array audio chunk.
     */
    transcribe(samples: Float32Array, sampleRate?: number, prompt?: string): Promise<TranscribeResult>;
}
//# sourceMappingURL=local-whisper.d.ts.map