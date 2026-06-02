/**
 * Shared paths for CLI and MCP server.
 *
 * Transcription files are always stored in a fixed location
 * so the MCP server can find them regardless of which directory
 * OpenCode is running from.
 */
import { homedir } from "node:os";
import { join } from "node:path";
/** Base directory for all alt-live-lecture data */
export const DATA_DIR = join(homedir(), ".local", "share", "alt-live-lecture");
/** Directory where transcription .txt files are stored */
export const TRANSCRIPTS_DIR = join(DATA_DIR, "transcripts");
/** Path to the symlink that always points to the current/latest transcript */
export const CURRENT_TRANSCRIPT = join(DATA_DIR, "current.txt");
//# sourceMappingURL=paths.js.map