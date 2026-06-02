/**
 * Shared paths for CLI and MCP server.
 *
 * Transcription files are always stored in a fixed location
 * so the MCP server can find them regardless of which directory
 * OpenCode is running from.
 */
/** Base directory for all alt-live-lecture data */
export declare const DATA_DIR: string;
/** Directory where transcription .txt files are stored */
export declare const TRANSCRIPTS_DIR: string;
/** Path to the symlink that always points to the current/latest transcript */
export declare const CURRENT_TRANSCRIPT: string;
//# sourceMappingURL=paths.d.ts.map