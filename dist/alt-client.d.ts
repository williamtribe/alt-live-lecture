/**
 * Alt Local HTTP API Client
 *
 * Handles port discovery, authentication, and all API calls to Alt.
 */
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
export declare function readTokenFromFile(): Promise<string | null>;
export declare function discoverPort(): Promise<number | null>;
export declare class AltClient {
    private baseUrl;
    private token;
    constructor(port: number, token: string);
    static create(token?: string, port?: number): Promise<AltClient>;
    private request;
    getStatus(): Promise<StatusData>;
    getTranscribeStatus(): Promise<TranscribeStatus>;
    /**
     * Send raw PCM audio (Float32Array) for transcription.
     * The audio must be base64-encoded Float32Array buffer.
     */
    transcribe(audioBuffer: Float32Array, language?: string, prompt?: string): Promise<TranscribeResult>;
    getLectureNotes(): Promise<LectureNote[]>;
    getLectureNote(id: number): Promise<LectureNote | null>;
    getLectureNoteWithComponents(id: number): Promise<{
        note: LectureNote;
        components: NoteComponent[];
    }>;
    searchLectureNotes(query: string): Promise<LectureNote[]>;
    getRecentLectureNotes(limit?: number): Promise<LectureNote[]>;
    getLectureNoteStats(): Promise<Record<string, unknown>>;
    createLectureNote(data: {
        folder_id?: number | null;
        title: string;
        lecture_date?: string;
        status?: string;
    }): Promise<LectureNote>;
    updateLectureNote(id: number, data: Partial<LectureNote>): Promise<LectureNote>;
    getNoteComponents(noteId: number): Promise<NoteComponent[]>;
    createNoteComponent(data: {
        note_id: number;
        component_type: string;
        title: string;
        content_text: string;
    }): Promise<NoteComponent>;
    updateNoteComponent(id: number, data: Partial<NoteComponent>): Promise<NoteComponent>;
    getFolderTree(): Promise<unknown>;
    streamEvents(): AsyncGenerator<{
        event: string;
        data: string;
    }>;
}
//# sourceMappingURL=alt-client.d.ts.map