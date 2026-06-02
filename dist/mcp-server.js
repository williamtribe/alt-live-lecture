#!/usr/bin/env node
/**
 * Alt Live Lecture MCP Server
 *
 * Provides tools for OpenCode/Claude to:
 * - Read the live transcription file
 * - Query Alt's lecture notes for context
 * - Search existing notes
 * - Get note components (summaries, memos, slides)
 * - Control recording (start/stop)
 */
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema, ListResourcesRequestSchema, ReadResourceRequestSchema, } from "@modelcontextprotocol/sdk/types.js";
import { readFile, readdir, realpath } from "node:fs/promises";
import { resolve, join, dirname } from "node:path";
import { existsSync } from "node:fs";
import { exec } from "node:child_process";
import { promisify } from "node:util";
const execAsync = promisify(exec);
import { AltClient } from "./alt-client.js";
import { TRANSCRIPTS_DIR, CURRENT_TRANSCRIPT } from "./paths.js";
import { listCourses, getCourseLectures, searchLectures, listAllTranscriptFiles, } from "./courses.js";
// ── State ──────────────────────────────────────────────────────────────
let altClient = null;
async function getClient() {
    if (!altClient) {
        altClient = await AltClient.create(process.env.ALT_TOKEN);
    }
    return altClient;
}
// ── Server Setup ───────────────────────────────────────────────────────
const server = new Server({
    name: "alt-live-lecture",
    version: "0.1.0",
}, {
    capabilities: {
        tools: {},
        resources: {},
    },
});
// ── Tools ──────────────────────────────────────────────────────────────
server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
        {
            name: "read_live_transcript",
            description: "Read the current live transcription file. Returns the full or latest N lines of the ongoing lecture transcription. Use this to understand what's being discussed in the lecture right now.",
            inputSchema: {
                type: "object",
                properties: {
                    file_path: {
                        type: "string",
                        description: "Path to the transcription .txt file. If not provided, reads the current active transcript from ~/.local/share/alt-live-lecture/.",
                    },
                    last_n_lines: {
                        type: "number",
                        description: "Return only the last N lines (for efficiency). Default: return all.",
                    },
                },
            },
        },
        {
            name: "get_lecture_notes",
            description: "List all lecture notes from Alt. Useful for finding reference material from past lectures.",
            inputSchema: {
                type: "object",
                properties: {
                    limit: {
                        type: "number",
                        description: "Max number of recent notes to return (default: 20)",
                    },
                },
            },
        },
        {
            name: "get_lecture_note_detail",
            description: "Get a specific lecture note with all its components (transcript, summary, memo, slides). Use this to reference past lecture content for context.",
            inputSchema: {
                type: "object",
                properties: {
                    note_id: {
                        type: "number",
                        description: "The lecture note ID",
                    },
                },
                required: ["note_id"],
            },
        },
        {
            name: "search_lecture_notes",
            description: "Search lecture notes by keyword. Searches titles and component content. Use this to find relevant past lectures related to the current topic.",
            inputSchema: {
                type: "object",
                properties: {
                    query: {
                        type: "string",
                        description: "Search query",
                    },
                },
                required: ["query"],
            },
        },
        {
            name: "get_note_components",
            description: "Get all components (transcript, summary, memo, etc.) for a specific lecture note.",
            inputSchema: {
                type: "object",
                properties: {
                    note_id: {
                        type: "number",
                        description: "The lecture note ID",
                    },
                },
                required: ["note_id"],
            },
        },
        {
            name: "get_alt_status",
            description: "Check if Alt server is running and Whisper transcription is ready.",
            inputSchema: {
                type: "object",
                properties: {},
            },
        },
        {
            name: "get_folder_tree",
            description: "Get the folder hierarchy from Alt. Useful for understanding how lecture notes are organized.",
            inputSchema: {
                type: "object",
                properties: {},
            },
        },
        {
            name: "create_lecture_note",
            description: "Create a new lecture note in Alt with the transcription or summary.",
            inputSchema: {
                type: "object",
                properties: {
                    title: {
                        type: "string",
                        description: "Note title",
                    },
                    folder_id: {
                        type: "number",
                        description: "Folder ID (optional, null for root)",
                    },
                    lecture_date: {
                        type: "string",
                        description: "Lecture date in YYYY-MM-DD format",
                    },
                    status: {
                        type: "string",
                        description: "Note status: draft, completed, etc.",
                        default: "draft",
                    },
                },
                required: ["title"],
            },
        },
        {
            name: "add_note_component",
            description: "Add a component (memo, transcript, summary) to an existing lecture note.",
            inputSchema: {
                type: "object",
                properties: {
                    note_id: {
                        type: "number",
                        description: "The lecture note ID to add to",
                    },
                    component_type: {
                        type: "string",
                        description: "Component type: memo, transcript, summary, slide, meeting_notes",
                    },
                    title: {
                        type: "string",
                        description: "Component title",
                    },
                    content_text: {
                        type: "string",
                        description: "Component content text",
                    },
                },
                required: ["note_id", "component_type", "title", "content_text"],
            },
        },
        {
            name: "list_courses",
            description: "List all courses (subjects) and their lecture counts. Use this to see what courses are available.",
            inputSchema: {
                type: "object",
                properties: {},
            },
        },
        {
            name: "list_lectures",
            description: "List all lectures for a specific course, or all lectures across all courses if no course_id is given. Shows file sizes and dates.",
            inputSchema: {
                type: "object",
                properties: {
                    course_id: {
                        type: "string",
                        description: "Course ID to filter by (e.g. 'os', 'algorithms'). If omitted, shows all courses.",
                    },
                },
            },
        },
        {
            name: "read_course_transcript",
            description: "Read a specific lecture transcript by course and lecture name. Use list_lectures first to find available lectures.",
            inputSchema: {
                type: "object",
                properties: {
                    course_id: {
                        type: "string",
                        description: "Course ID (e.g. 'os')",
                    },
                    lecture_name: {
                        type: "string",
                        description: "Lecture name to search for (partial match supported)",
                    },
                    last_n_lines: {
                        type: "number",
                        description: "Return only the last N lines",
                    },
                },
                required: ["course_id"],
            },
        },
        {
            name: "search_transcripts",
            description: "Search across all lecture transcripts by keyword in course names and lecture names.",
            inputSchema: {
                type: "object",
                properties: {
                    query: {
                        type: "string",
                        description: "Search query",
                    },
                },
                required: ["query"],
            },
        },
        {
            name: "list_transcript_files",
            description: "List all transcript files on disk with sizes and modification times.",
            inputSchema: {
                type: "object",
                properties: {},
            },
        },
        {
            name: "embed_lecture_slides",
            description: "Generate semantic embeddings for slides in a lecture transcript using local models (cost: $0). Creates a vector database for semantic search. Must have slide markers first.",
            inputSchema: {
                type: "object",
                properties: {
                    course_id: {
                        type: "string",
                        description: "Course ID (e.g. 'ie331')",
                    },
                    lecture_name: {
                        type: "string",
                        description: "Lecture name (e.g. '4-1')",
                    },
                    model_name: {
                        type: "string",
                        description: "Embedding model: 'all-MiniLM-L6-v2' (default), 'all-mpnet-base-v2', or 'paraphrase-multilingual-MiniLM-L12-v2'",
                    },
                },
            },
        },
        {
            name: "semantic_search_slides",
            description: "Search lecture slides using semantic similarity (RAG). Finds most relevant slides for a query using local embeddings. Much better than keyword search - understands meaning, not just words.",
            inputSchema: {
                type: "object",
                properties: {
                    query: {
                        type: "string",
                        description: "Search query (natural language)",
                    },
                    course_id: {
                        type: "string",
                        description: "Course ID to search in (e.g. 'ie331'). If omitted, searches current transcript.",
                    },
                    lecture_name: {
                        type: "string",
                        description: "Lecture name (e.g. '4-1'). If omitted, searches current transcript.",
                    },
                    top_k: {
                        type: "number",
                        description: "Number of results to return (default: 3)",
                    },
                },
                required: ["query"],
            },
        },
    ],
}));
server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    try {
        switch (name) {
            case "read_live_transcript": {
                let filePath = args.file_path;
                const lastN = args.last_n_lines;
                // Auto-discover: current.txt symlink → latest in transcripts dir
                if (!filePath) {
                    if (existsSync(CURRENT_TRANSCRIPT)) {
                        filePath = await realpath(CURRENT_TRANSCRIPT);
                    }
                    else {
                        // Fallback: find most recent file in transcripts dir
                        try {
                            const files = await readdir(TRANSCRIPTS_DIR);
                            const transcriptFiles = files
                                .filter((f) => f.startsWith("lecture-") && f.endsWith(".txt"))
                                .sort()
                                .reverse();
                            if (transcriptFiles.length > 0) {
                                filePath = join(TRANSCRIPTS_DIR, transcriptFiles[0]);
                            }
                        }
                        catch {
                            // directory may not exist
                        }
                    }
                    if (!filePath) {
                        return {
                            content: [
                                {
                                    type: "text",
                                    text: "No active transcript found. Start the CLI first: alt-lecture start",
                                },
                            ],
                        };
                    }
                }
                const resolvedPath = resolve(filePath);
                const content = await readFile(resolvedPath, "utf-8");
                let result;
                if (lastN) {
                    const lines = content.split("\n");
                    result = lines.slice(-lastN).join("\n");
                }
                else {
                    result = content;
                }
                return {
                    content: [
                        {
                            type: "text",
                            text: `File: ${resolvedPath}\n\n${result}`,
                        },
                    ],
                };
            }
            case "get_lecture_notes": {
                const client = await getClient();
                const limit = args.limit || 20;
                const notes = await client.getRecentLectureNotes(limit);
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify(notes, null, 2),
                        },
                    ],
                };
            }
            case "get_lecture_note_detail": {
                const client = await getClient();
                const noteId = args.note_id;
                const result = await client.getLectureNoteWithComponents(noteId);
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify(result, null, 2),
                        },
                    ],
                };
            }
            case "search_lecture_notes": {
                const client = await getClient();
                const query = args.query;
                const notes = await client.searchLectureNotes(query);
                return {
                    content: [
                        {
                            type: "text",
                            text: notes.length > 0
                                ? JSON.stringify(notes, null, 2)
                                : `No lecture notes found for query: "${query}"`,
                        },
                    ],
                };
            }
            case "get_note_components": {
                const client = await getClient();
                const noteId = args.note_id;
                const components = await client.getNoteComponents(noteId);
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify(components, null, 2),
                        },
                    ],
                };
            }
            case "get_alt_status": {
                const client = await getClient();
                const status = await client.getStatus();
                const transcribe = await client.getTranscribeStatus();
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify({
                                server: status,
                                transcription: transcribe,
                            }, null, 2),
                        },
                    ],
                };
            }
            case "get_folder_tree": {
                const client = await getClient();
                const tree = await client.getFolderTree();
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify(tree, null, 2),
                        },
                    ],
                };
            }
            case "create_lecture_note": {
                const client = await getClient();
                const a = args;
                const note = await client.createLectureNote({
                    title: a.title,
                    folder_id: a.folder_id || null,
                    lecture_date: a.lecture_date ||
                        new Date().toISOString().slice(0, 10),
                    status: a.status || "draft",
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Created lecture note #${note.id}: "${note.title}"\n${JSON.stringify(note, null, 2)}`,
                        },
                    ],
                };
            }
            case "add_note_component": {
                const client = await getClient();
                const a = args;
                const component = await client.createNoteComponent({
                    note_id: a.note_id,
                    component_type: a.component_type,
                    title: a.title,
                    content_text: a.content_text,
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Added ${component.component_type} component #${component.id} to note #${component.note_id}\n${JSON.stringify(component, null, 2)}`,
                        },
                    ],
                };
            }
            case "list_courses": {
                const courses = await listCourses();
                if (courses.length === 0) {
                    return {
                        content: [{ type: "text", text: "No courses yet. Start recording with: alt-lecture start -c <course> -n <name>" }],
                    };
                }
                const summary = courses.map((c) => ({
                    id: c.id,
                    name: c.name,
                    description: c.description,
                    lectureCount: c.lectures.length,
                    createdAt: c.createdAt,
                }));
                return {
                    content: [{ type: "text", text: JSON.stringify(summary, null, 2) }],
                };
            }
            case "list_lectures": {
                const a = args;
                const courseId = a.course_id;
                if (courseId) {
                    const lectures = await getCourseLectures(courseId);
                    if (lectures.length === 0) {
                        return {
                            content: [{ type: "text", text: `No lectures found for course "${courseId}"` }],
                        };
                    }
                    return {
                        content: [{ type: "text", text: JSON.stringify(lectures, null, 2) }],
                    };
                }
                // All courses
                const courses = await listCourses();
                const all = {};
                for (const c of courses) {
                    all[`${c.id} (${c.name})`] = await getCourseLectures(c.id);
                }
                return {
                    content: [{ type: "text", text: JSON.stringify(all, null, 2) }],
                };
            }
            case "read_course_transcript": {
                const a = args;
                const courseId = a.course_id;
                const lectureName = a.lecture_name;
                const lastN = a.last_n_lines;
                const lectures = await getCourseLectures(courseId);
                if (lectures.length === 0) {
                    return {
                        content: [{ type: "text", text: `No lectures for course "${courseId}"` }],
                    };
                }
                // Find matching lecture (or latest)
                let target = lectures[lectures.length - 1]; // default: latest
                if (lectureName) {
                    const q = lectureName.toLowerCase();
                    const match = lectures.find((l) => l.name.toLowerCase().includes(q));
                    if (match)
                        target = match;
                }
                const filePath = join(TRANSCRIPTS_DIR, target.file);
                try {
                    const content = await readFile(filePath, "utf-8");
                    let result = content;
                    if (lastN) {
                        result = content.split("\n").slice(-lastN).join("\n");
                    }
                    return {
                        content: [{ type: "text", text: `Course: ${courseId} | Lecture: ${target.name} | Date: ${target.date}\nFile: ${filePath}\n\n${result}` }],
                    };
                }
                catch {
                    return {
                        content: [{ type: "text", text: `File not found: ${filePath}` }],
                        isError: true,
                    };
                }
            }
            case "search_transcripts": {
                const a = args;
                const query = a.query;
                const results = await searchLectures(query);
                if (results.length === 0) {
                    return {
                        content: [{ type: "text", text: `No lectures matching "${query}"` }],
                    };
                }
                const summary = results.map((r) => ({
                    course: r.course.id,
                    courseName: r.course.name,
                    lecture: r.lecture.name,
                    date: r.lecture.date,
                    file: r.filePath,
                }));
                return {
                    content: [{ type: "text", text: JSON.stringify(summary, null, 2) }],
                };
            }
            case "list_transcript_files": {
                const files = await listAllTranscriptFiles();
                if (files.length === 0) {
                    return {
                        content: [{ type: "text", text: "No transcript files found." }],
                    };
                }
                return {
                    content: [{ type: "text", text: JSON.stringify(files, null, 2) }],
                };
            }
            case "embed_lecture_slides": {
                const courseId = args.course_id;
                const lectureName = args.lecture_name;
                const modelName = args.model_name;
                // Find transcript file
                let transcriptPath = null;
                if (courseId && lectureName) {
                    // Search for specific lecture
                    const courseLectures = await getCourseLectures(courseId);
                    const lecture = courseLectures.find((l) => l.name.includes(lectureName));
                    if (lecture) {
                        transcriptPath = join(TRANSCRIPTS_DIR, lecture.file);
                    }
                }
                else {
                    // Use current transcript
                    if (existsSync(CURRENT_TRANSCRIPT)) {
                        transcriptPath = await realpath(CURRENT_TRANSCRIPT);
                    }
                }
                if (!transcriptPath) {
                    return {
                        content: [
                            {
                                type: "text",
                                text: "Could not find transcript file. Provide course_id and lecture_name, or ensure a lecture is currently recording.",
                            },
                        ],
                        isError: true,
                    };
                }
                // Get script directory
                const scriptDir = join(dirname(new URL(import.meta.url).pathname), '..', 'scripts');
                const embedScript = join(scriptDir, 'embed-slides.py');
                // Build command
                const cmd = modelName
                    ? `python3 "${embedScript}" "${transcriptPath}" "${modelName}"`
                    : `python3 "${embedScript}" "${transcriptPath}"`;
                try {
                    const { stdout, stderr } = await execAsync(cmd);
                    return {
                        content: [
                            {
                                type: "text",
                                text: `Successfully generated embeddings!\n\n${stdout}\n${stderr ? `Warnings: ${stderr}` : ''}`,
                            },
                        ],
                    };
                }
                catch (error) {
                    return {
                        content: [
                            {
                                type: "text",
                                text: `Failed to generate embeddings: ${error.message}\n\nMake sure you have installed: pip install sentence-transformers faiss-cpu numpy\n\nStderr: ${error.stderr}`,
                            },
                        ],
                        isError: true,
                    };
                }
            }
            case "semantic_search_slides": {
                const query = args.query;
                const courseId = args.course_id;
                const lectureName = args.lecture_name;
                const topK = args.top_k || 3;
                // Find transcript file
                let transcriptPath = null;
                if (courseId && lectureName) {
                    // Search for specific lecture
                    const courseLectures = await getCourseLectures(courseId);
                    const lecture = courseLectures.find((l) => l.name.includes(lectureName));
                    if (lecture) {
                        transcriptPath = join(TRANSCRIPTS_DIR, lecture.file);
                    }
                }
                else {
                    // Use current transcript
                    if (existsSync(CURRENT_TRANSCRIPT)) {
                        transcriptPath = await realpath(CURRENT_TRANSCRIPT);
                    }
                }
                if (!transcriptPath) {
                    return {
                        content: [
                            {
                                type: "text",
                                text: "Could not find transcript file. Provide course_id and lecture_name, or ensure a lecture is currently recording.",
                            },
                        ],
                        isError: true,
                    };
                }
                // Get script directory
                const scriptDir = join(dirname(new URL(import.meta.url).pathname), '..', 'scripts');
                const searchScript = join(scriptDir, 'search-slides.py');
                // Build command
                const cmd = `python3 "${searchScript}" "${query}" "${transcriptPath}" ${topK}`;
                try {
                    const { stdout, stderr } = await execAsync(cmd);
                    // Parse results if possible
                    return {
                        content: [
                            {
                                type: "text",
                                text: `Search results for "${query}":\n\n${stdout}${stderr ? `\n\nWarnings: ${stderr}` : ''}`,
                            },
                        ],
                    };
                }
                catch (error) {
                    // Check if embeddings don't exist
                    if (error.message.includes('Embeddings not found')) {
                        return {
                            content: [
                                {
                                    type: "text",
                                    text: `Embeddings not found for this lecture.\n\nGenerate embeddings first using: embed_lecture_slides\n\nError: ${error.message}`,
                                },
                            ],
                            isError: true,
                        };
                    }
                    return {
                        content: [
                            {
                                type: "text",
                                text: `Search failed: ${error.message}\n\nStderr: ${error.stderr}`,
                            },
                        ],
                        isError: true,
                    };
                }
            }
            default:
                return {
                    content: [
                        {
                            type: "text",
                            text: `Unknown tool: ${name}`,
                        },
                    ],
                    isError: true,
                };
        }
    }
    catch (error) {
        return {
            content: [
                {
                    type: "text",
                    text: `Error: ${error instanceof Error ? error.message : String(error)}`,
                },
            ],
            isError: true,
        };
    }
});
// ── Resources (for transcript file monitoring) ─────────────────────────
server.setRequestHandler(ListResourcesRequestSchema, async () => ({
    resources: [
        {
            uri: "lecture://current-transcript",
            name: "Current Lecture Transcript",
            description: "The currently active live transcription file",
            mimeType: "text/plain",
        },
    ],
}));
server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
    if (request.params.uri === "lecture://current-transcript") {
        try {
            let filePath = null;
            if (existsSync(CURRENT_TRANSCRIPT)) {
                filePath = await realpath(CURRENT_TRANSCRIPT);
            }
            else {
                const files = await readdir(TRANSCRIPTS_DIR);
                const transcriptFiles = files
                    .filter((f) => f.startsWith("lecture-") && f.endsWith(".txt"))
                    .sort()
                    .reverse();
                if (transcriptFiles.length > 0) {
                    filePath = join(TRANSCRIPTS_DIR, transcriptFiles[0]);
                }
            }
            if (!filePath) {
                return {
                    contents: [
                        {
                            uri: request.params.uri,
                            mimeType: "text/plain",
                            text: "No transcript file found. Start recording first.",
                        },
                    ],
                };
            }
            const content = await readFile(filePath, "utf-8");
            return {
                contents: [
                    {
                        uri: request.params.uri,
                        mimeType: "text/plain",
                        text: content,
                    },
                ],
            };
        }
        catch {
            return {
                contents: [
                    {
                        uri: request.params.uri,
                        mimeType: "text/plain",
                        text: "Error reading transcript file.",
                    },
                ],
            };
        }
    }
    throw new Error(`Unknown resource: ${request.params.uri}`);
});
// ── Start ──────────────────────────────────────────────────────────────
async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error("Alt Live Lecture MCP server running on stdio");
}
main().catch((err) => {
    console.error("MCP server failed to start:", err);
    process.exit(1);
});
//# sourceMappingURL=mcp-server.js.map