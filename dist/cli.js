#!/usr/bin/env node
/**
 * alt-lecture CLI
 *
 * Real-time lecture transcription organized by course.
 *
 * Usage:
 *   alt-lecture start -c os -n week3              # Record OS lecture
 *   alt-lecture start -c algorithms -n sorting    # Record algorithms lecture
 *   alt-lecture courses                            # List courses
 *   alt-lecture lectures -c os                     # List OS lectures
 *   alt-lecture status                             # Check engines
 */
import { appendFile, writeFile, mkdir, unlink, symlink } from "node:fs/promises";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
import { AltClient } from "./alt-client.js";
import { LocalWhisper } from "./local-whisper.js";
import { StreamWhisper } from "./stream-whisper.js";
import { AudioCapture } from "./audio-capture.js";
import { TRANSCRIPTS_DIR, CURRENT_TRANSCRIPT } from "./paths.js";
import { addLecture, listCourses, getCourseLectures, createCourse, listAllTranscriptFiles, } from "./courses.js";
class AltEngine {
    client;
    constructor(client) {
        this.client = client;
    }
    async transcribe(samples, language, prompt) {
        return this.client.transcribe(samples, language, prompt);
    }
}
class LocalEngine {
    whisper;
    constructor(whisper) {
        this.whisper = whisper;
    }
    async transcribe(samples, _language, prompt) {
        return this.whisper.transcribe(samples, 16000, prompt);
    }
}
function parseArgs(args) {
    const options = {
        command: "help",
        language: "ko",
        engine: "stream",
        stepMs: 3000,
        lengthMs: 10000,
        chunkDuration: 10,
    };
    const positional = args.filter((a) => !a.startsWith("-"));
    const cmd = positional[0];
    const commands = {
        start: "start",
        status: "status",
        courses: "courses",
        lectures: "lectures",
        "add-course": "add-course",
        files: "files",
        help: "help",
    };
    options.command = commands[cmd] || "help";
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        const next = args[i + 1];
        switch (arg) {
            case "-c":
            case "--course":
                if (next) {
                    options.course = next;
                    i++;
                }
                break;
            case "-n":
            case "--name":
                if (next) {
                    options.lectureName = next;
                    i++;
                }
                break;
            case "--display-name":
                if (next) {
                    options.courseDisplayName = next;
                    i++;
                }
                break;
            case "--description":
                if (next) {
                    options.courseDescription = next;
                    i++;
                }
                break;
            case "-o":
            case "--output":
                if (next) {
                    options.outputFile = next;
                    i++;
                }
                break;
            case "-l":
            case "--language":
                if (next) {
                    options.language = next;
                    i++;
                }
                break;
            case "-e":
            case "--engine":
                if (next) {
                    options.engine = next;
                    i++;
                }
                break;
            case "--step":
                if (next) {
                    options.stepMs = parseInt(next, 10);
                    i++;
                }
                break;
            case "--length":
                if (next) {
                    options.lengthMs = parseInt(next, 10);
                    i++;
                }
                break;
            case "-d":
            case "--duration":
                if (next) {
                    options.chunkDuration = parseInt(next, 10);
                    i++;
                }
                break;
            case "-m":
            case "--model":
                if (next) {
                    options.modelPath = next;
                    i++;
                }
                break;
            case "-t":
            case "--token":
                if (next) {
                    options.token = next;
                    i++;
                }
                break;
            case "-p":
            case "--port":
                if (next) {
                    options.port = parseInt(next, 10);
                    i++;
                }
                break;
            case "-i":
            case "--input":
                if (next) {
                    options.inputSource = next;
                    i++;
                }
                break;
            case "--vad-thold":
                if (next) {
                    options.vadThreshold = parseFloat(next);
                    i++;
                }
                break;
            case "--freq-thold":
                if (next) {
                    options.freqThreshold = parseFloat(next);
                    i++;
                }
                break;
            case "--beam-size":
                if (next) {
                    options.beamSize = parseInt(next, 10);
                    i++;
                }
                break;
            case "--max-tokens":
                if (next) {
                    options.maxTokens = parseInt(next, 10);
                    i++;
                }
                break;
        }
    }
    return options;
}
// ── Formatting ─────────────────────────────────────────────────────────
function formatTime(date) {
    return date.toLocaleTimeString("ko-KR", { hour12: false });
}
function formatElapsed(startTime) {
    const elapsed = Math.floor((Date.now() - startTime.getTime()) / 1000);
    const m = Math.floor(elapsed / 60);
    const s = elapsed % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
function formatSize(bytes) {
    if (bytes < 1024)
        return `${bytes}B`;
    if (bytes < 1024 * 1024)
        return `${(bytes / 1024).toFixed(1)}KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}
/**
 * Find BlackHole audio device ID by listing SDL2 audio devices.
 * whisper-stream uses SDL2, so we query device list from whisper-stream --list-devices
 * or fall back to a known common device ID.
 */
async function findBlackholeDevice() {
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const execAsync = promisify(execFile);
    try {
        // Try listing devices using whisper-stream
        const { stderr } = await execAsync("whisper-stream", ["--list-devices"], { timeout: 5000 });
        const lines = stderr.split("\n");
        for (const line of lines) {
            if (line.toLowerCase().includes("blackhole")) {
                const match = line.match(/(\d+):/);
                if (match) {
                    return parseInt(match[1], 10);
                }
            }
        }
    }
    catch {
        // whisper-stream --list-devices may not exist in all versions
    }
    // Fallback: try system_profiler to at least check BlackHole is installed
    try {
        const { stdout } = await execAsync("system_profiler", ["SPAudioDataType"]);
        if (stdout.includes("BlackHole")) {
            // BlackHole is installed but we don't know the SDL device ID
            // Common IDs: usually device 1 or 2 after default
            // User can override with --input <device_id>
            console.log("BlackHole detected. If audio capture fails, use --input <device_id>");
            console.log("Find device ID with: whisper-stream --list-devices");
            return 1; // reasonable default
        }
    }
    catch {
        // ignore
    }
    return -1;
}
async function updateCurrentLink(outputPath) {
    try {
        if (existsSync(CURRENT_TRANSCRIPT)) {
            await unlink(CURRENT_TRANSCRIPT);
        }
        await symlink(outputPath, CURRENT_TRANSCRIPT);
    }
    catch {
        // not critical
    }
}
// ── Commands ───────────────────────────────────────────────────────────
async function cmdCourses() {
    const courses = await listCourses();
    if (courses.length === 0) {
        console.log("No courses yet. Start recording to auto-create:");
        console.log("  alt-lecture start -c os -n week1");
        return;
    }
    console.log("=== Courses ===\n");
    for (const c of courses) {
        const count = c.lectures.length;
        const desc = c.description ? ` - ${c.description}` : "";
        console.log(`  ${c.id.padEnd(20)} ${c.name}${desc}  (${count} lectures)`);
    }
}
async function cmdLectures(options) {
    if (!options.course) {
        // Show all courses with their lectures
        const courses = await listCourses();
        if (courses.length === 0) {
            console.log("No courses yet.");
            return;
        }
        for (const c of courses) {
            console.log(`\n=== ${c.name} (${c.id}) ===`);
            const lectures = await getCourseLectures(c.id);
            if (lectures.length === 0) {
                console.log("  (no lectures)");
            }
            else {
                for (const lec of lectures) {
                    const size = lec.size ? formatSize(lec.size) : "?";
                    console.log(`  ${lec.date}  ${lec.name.padEnd(25)} ${size}`);
                }
            }
        }
        return;
    }
    const lectures = await getCourseLectures(options.course);
    if (lectures.length === 0) {
        console.log(`No lectures for course "${options.course}".`);
        return;
    }
    console.log(`\n=== ${options.course} ===`);
    for (const lec of lectures) {
        const size = lec.size ? formatSize(lec.size) : "?";
        console.log(`  ${lec.date}  ${lec.name.padEnd(25)} [${lec.language}]  ${size}`);
    }
}
async function cmdAddCourse(options) {
    if (!options.course) {
        console.error("Usage: alt-lecture add-course -c <id> --display-name <name>");
        process.exit(1);
    }
    const name = options.courseDisplayName || options.course;
    const course = await createCourse(options.course, name, options.courseDescription);
    console.log(`Created course: ${course.id} ("${course.name}")`);
}
async function cmdFiles() {
    const files = await listAllTranscriptFiles();
    if (files.length === 0) {
        console.log("No transcript files found.");
        return;
    }
    console.log("=== Transcript Files ===\n");
    for (const f of files) {
        console.log(`  [${f.course}] ${f.file.padEnd(40)} ${formatSize(f.size)}  ${f.modified.slice(0, 19)}`);
    }
}
async function cmdStatus(options) {
    console.log("=== Engine Status ===\n");
    // Check whisper-stream
    console.log("[Stream - whisper-stream]");
    const stream = new StreamWhisper({ language: options.language });
    const streamCheck = await stream.check();
    console.log(`  Binary: ${streamCheck.binaryOk ? "OK" : "NOT FOUND"}`);
    console.log(`  Model:  ${streamCheck.modelOk ? `OK (${streamCheck.modelPath.split("/").pop()})` : "NOT FOUND"}`);
    // Check local whisper-cli
    console.log("\n[Local - whisper-cli]");
    const local = new LocalWhisper({ language: options.language });
    const localCheck = await local.check();
    console.log(`  Binary: ${localCheck.binaryOk ? "OK" : "NOT FOUND"}`);
    console.log(`  Model:  ${localCheck.modelOk ? `OK (${localCheck.modelPath.split("/").pop()})` : "NOT FOUND"}`);
    // Check Alt API
    console.log("\n[Alt API]");
    try {
        const client = await AltClient.create(options.token || process.env.ALT_TOKEN, options.port);
        const status = await client.getStatus();
        console.log(`  Server:  v${status.version}, uptime ${Math.floor(status.uptime)}s`);
    }
    catch {
        console.log(`  Server:  NOT AVAILABLE`);
    }
    // Courses summary
    console.log("\n[Courses]");
    const courses = await listCourses();
    if (courses.length === 0) {
        console.log("  No courses yet");
    }
    else {
        for (const c of courses) {
            console.log(`  ${c.id}: ${c.lectures.length} lectures`);
        }
    }
}
// ── Start Commands ─────────────────────────────────────────────────────
async function resolveOutputPath(options) {
    // If explicit output file given, use it
    if (options.outputFile) {
        return resolve(options.outputFile);
    }
    // If course specified, register and get path from courses.json
    if (options.course) {
        const name = options.lectureName || `lecture-${Date.now()}`;
        const { filePath } = await addLecture(options.course, name, options.language);
        return filePath;
    }
    // Fallback: uncategorized file in transcripts root
    await mkdir(TRANSCRIPTS_DIR, { recursive: true });
    const ts = new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-");
    return resolve(TRANSCRIPTS_DIR, `lecture-${ts}.txt`);
}
async function cmdStartStream(options) {
    const outputPath = await resolveOutputPath(options);
    await updateCurrentLink(outputPath);
    // Ensure parent dir
    const parentDir = outputPath.substring(0, outputPath.lastIndexOf("/"));
    await mkdir(parentDir, { recursive: true });
    const courseLabel = options.course ? `[${options.course}] ` : "";
    const nameLabel = options.lectureName || "";
    console.log("=== Alt Live Lecture - Stream Mode ===");
    // Resolve capture device for system audio
    let captureDevice = -1; // default mic
    let inputLabel = "Microphone (default)";
    if (options.inputSource === "system" || options.inputSource === "blackhole") {
        // BlackHole device - need to find its ID
        captureDevice = await findBlackholeDevice();
        if (captureDevice === -1) {
            console.error("BlackHole not found! Install with: brew install --cask blackhole-2ch");
            console.error("Then reboot and run: ./scripts/setup-system-audio.sh");
            process.exit(1);
        }
        inputLabel = `System Audio (BlackHole, device: ${captureDevice})`;
    }
    else if (options.inputSource && !isNaN(parseInt(options.inputSource))) {
        captureDevice = parseInt(options.inputSource);
        inputLabel = `Device ${captureDevice}`;
    }
    if (options.course)
        console.log(`Course:   ${options.course}`);
    if (options.lectureName)
        console.log(`Lecture:  ${options.lectureName}`);
    console.log(`Output:   ${outputPath}`);
    console.log(`Language: ${options.language}`);
    console.log(`Input:    ${inputLabel}`);
    console.log(`Step:     ${options.stepMs}ms`);
    console.log(`Window:   ${options.lengthMs}ms`);
    console.log(`VAD:      ${options.vadThreshold ?? 0.35}`);
    console.log(`Beam:     ${options.beamSize ?? 2}`);
    console.log("");
    const whisper = new StreamWhisper({
        language: options.language,
        modelPath: options.modelPath,
        stepMs: options.stepMs,
        lengthMs: options.lengthMs,
        captureDevice,
        vadThreshold: options.vadThreshold,
        freqThreshold: options.freqThreshold,
        beamSize: options.beamSize,
        maxTokens: options.maxTokens,
    });
    const check = await whisper.check();
    if (!check.binaryOk) {
        console.error("whisper-stream not found. Install: brew install whisper-cpp");
        process.exit(1);
    }
    if (!check.modelOk) {
        console.error(`Model not found: ${check.modelPath}`);
        process.exit(1);
    }
    console.log(`Model: ${check.modelPath.split("/").pop()}`);
    // Initialize output file
    const header = [
        `# ${courseLabel}${nameLabel}`,
        `# Date: ${new Date().toLocaleDateString("ko-KR")}`,
        `# Started: ${new Date().toLocaleString("ko-KR")}`,
        `# Language: ${options.language}`,
        `# Engine: stream | Step: ${options.stepMs}ms | Window: ${options.lengthMs}ms`,
        "",
        "",
    ].join("\n");
    await writeFile(outputPath, header, "utf-8");
    const startTime = new Date();
    let segmentCount = 0;
    let totalChars = 0;
    whisper.on("segment", async (segment) => {
        segmentCount++;
        const elapsed = formatElapsed(startTime);
        const time = formatTime(segment.timestamp);
        totalChars += segment.text.length;
        const line = `[${time}] ${segment.text}\n`;
        await appendFile(outputPath, line, "utf-8");
        process.stdout.write(`\r\x1b[K`);
        console.log(`[${elapsed}] ${segment.text}`);
    });
    whisper.on("started", () => {
        console.log("\nLoading model & initializing microphone...");
    });
    whisper.on("ready", () => {
        console.log("Streaming started. Press Ctrl+C to stop.");
        console.log("---");
    });
    whisper.on("error", (err) => {
        console.error(`\nStream error: ${err.message}`);
    });
    whisper.on("stopped", () => {
        console.log("\n---");
        console.log(`Stopped. ${segmentCount} segments, ~${totalChars} chars`);
        console.log(`Saved to: ${outputPath}`);
    });
    const shutdown = () => {
        console.log("\n\nStopping...");
        whisper.stop();
        const footer = `\n# Ended: ${new Date().toLocaleString("ko-KR")}\n# Segments: ${segmentCount}\n# Total chars: ~${totalChars}\n`;
        appendFile(outputPath, footer, "utf-8")
            .then(() => process.exit(0))
            .catch(() => process.exit(1));
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
    try {
        whisper.start();
    }
    catch (err) {
        console.error(`Failed to start: ${err instanceof Error ? err.message : err}`);
        process.exit(1);
    }
}
async function cmdStartChunk(options) {
    const outputPath = await resolveOutputPath(options);
    await updateCurrentLink(outputPath);
    const parentDir = outputPath.substring(0, outputPath.lastIndexOf("/"));
    await mkdir(parentDir, { recursive: true });
    console.log("=== Alt Live Lecture - Chunk Mode ===");
    if (options.course)
        console.log(`Course:   ${options.course}`);
    if (options.lectureName)
        console.log(`Lecture:  ${options.lectureName}`);
    console.log(`Output:   ${outputPath}`);
    console.log(`Language: ${options.language}`);
    console.log(`Engine:   ${options.engine}`);
    console.log(`Chunk:    ${options.chunkDuration}s`);
    console.log("");
    let engine;
    if (options.engine === "local") {
        const whisper = new LocalWhisper({
            language: options.language,
            modelPath: options.modelPath,
        });
        const check = await whisper.check();
        if (!check.binaryOk || !check.modelOk) {
            console.error(check.error || "whisper-cli setup issue");
            process.exit(1);
        }
        console.log(`Model: ${check.modelPath.split("/").pop()}`);
        engine = new LocalEngine(whisper);
    }
    else {
        try {
            const client = await AltClient.create(options.token || process.env.ALT_TOKEN, options.port);
            const status = await client.getStatus();
            console.log(`Connected: Alt v${status.version}`);
            engine = new AltEngine(client);
        }
        catch (err) {
            console.error(`Failed: ${err instanceof Error ? err.message : err}`);
            process.exit(1);
        }
    }
    const courseLabel = options.course ? `[${options.course}] ` : "";
    const nameLabel = options.lectureName || "";
    const header = [
        `# ${courseLabel}${nameLabel}`,
        `# Date: ${new Date().toLocaleDateString("ko-KR")}`,
        `# Started: ${new Date().toLocaleString("ko-KR")}`,
        `# Language: ${options.language}`,
        `# Engine: ${options.engine} | Chunk: ${options.chunkDuration}s`,
        "",
        "",
    ].join("\n");
    await writeFile(outputPath, header, "utf-8");
    const capture = new AudioCapture({
        chunkDuration: options.chunkDuration,
        sampleRate: 16000,
    });
    const startTime = new Date();
    let chunkCount = 0;
    let totalChars = 0;
    let lastPrompt = "";
    let processing = false;
    capture.on("chunk", async (chunk) => {
        if (processing)
            return;
        processing = true;
        chunkCount++;
        const elapsed = formatElapsed(startTime);
        const time = formatTime(chunk.startTime);
        process.stdout.write(`\r[${elapsed}] Chunk #${chunkCount} - transcribing...`);
        try {
            const t0 = Date.now();
            const result = await engine.transcribe(chunk.samples, options.language, lastPrompt);
            const dt = ((Date.now() - t0) / 1000).toFixed(1);
            const text = result.text.trim();
            if (text) {
                totalChars += text.length;
                lastPrompt = text.slice(-200);
                await appendFile(outputPath, `[${time}] ${text}\n`, "utf-8");
                process.stdout.write(`\r\x1b[K`);
                console.log(`[${elapsed}] (${dt}s) ${text}`);
            }
            else {
                process.stdout.write(`\r\x1b[K[${elapsed}] (silence)\r`);
            }
        }
        catch (err) {
            process.stdout.write(`\r\x1b[K`);
            console.error(`[${elapsed}] Error: ${err instanceof Error ? err.message : err}`);
        }
        finally {
            processing = false;
        }
    });
    capture.on("error", (err) => console.error(`\nAudio error: ${err.message}`));
    capture.on("started", () => { console.log("\nRecording. Ctrl+C to stop.\n---"); });
    capture.on("stopped", () => {
        console.log(`\n---\nStopped. ${chunkCount} chunks, ~${totalChars} chars`);
        console.log(`Saved to: ${outputPath}`);
    });
    const shutdown = () => {
        console.log("\n\nStopping...");
        capture.stop();
        const footer = `\n# Ended: ${new Date().toLocaleString("ko-KR")}\n# Chunks: ${chunkCount}\n# Total chars: ~${totalChars}\n`;
        appendFile(outputPath, footer, "utf-8")
            .then(() => process.exit(0))
            .catch(() => process.exit(1));
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
    try {
        capture.start();
    }
    catch (err) {
        console.error(`Failed: ${err instanceof Error ? err.message : err}`);
        console.error("Make sure SoX is installed: brew install sox");
        process.exit(1);
    }
}
// ── Help ───────────────────────────────────────────────────────────────
function showHelp() {
    console.log(`
alt-lecture - Real-time lecture transcription by course

USAGE:
  alt-lecture start [options]              Start recording
  alt-lecture courses                      List all courses
  alt-lecture lectures [-c <course>]       List lectures (all or per course)
  alt-lecture add-course -c <id> [opts]    Create a course manually
  alt-lecture files                        List all transcript files
  alt-lecture status                       Check engines & courses
  alt-lecture help                         Show this help

RECORDING OPTIONS:
  -c, --course <id>       Course ID (e.g. os, algorithms, database)
  -n, --name <name>       Lecture name (e.g. week3, sorting, midterm-review)
  -l, --language <code>   Language: ko (default), en, ja, zh, etc.
  -e, --engine <type>     Engine: stream (default), local, alt
  -o, --output <file>     Override output file path
  -m, --model <path>      Custom GGML model path
  -i, --input <source>    Audio input: mic (default), system, blackhole, or device ID

  Stream options:
    --step <ms>           Transcription interval (default: 3000)
    --length <ms>         Audio window size (default: 10000)
    --vad-thold <N>       VAD threshold, lower = more sensitive (default: 0.35)
    --freq-thold <N>      High-pass frequency cutoff in Hz (default: 80)
    --beam-size <N>       Beam size for beam search (default: 2, -1 = greedy)
    --max-tokens <N>      Max tokens per audio chunk (default: 32)

  Chunk options:
    -d, --duration <sec>  Chunk duration (default: 10)

COURSE OPTIONS:
  --display-name <name>   Course display name for add-course
  --description <desc>    Course description for add-course

EXAMPLES:
  alt-lecture start -c os -n week3                  # OS week 3 (mic)
  alt-lecture start -c algo -n sorting -l en        # Algorithms in English
  alt-lecture start -c ie331 -n 4-1 -i system       # System audio (YouTube/Zoom)
  alt-lecture start -c ie331 -n 4-1 -i blackhole    # BlackHole device
  alt-lecture start -c ie331 -n 4-1 -i 2            # Specific device ID
  alt-lecture courses                               # See all courses
  alt-lecture lectures -c os                        # See OS lectures
  alt-lecture add-course -c os --display-name "Operating Systems"

FILE STRUCTURE:
  ~/.local/share/alt-live-lecture/
  ├── courses.json
  ├── current.txt → (symlink to active transcript)
  └── transcripts/
      ├── os/
      │   ├── 2026-03-23-week3.txt
      │   └── 2026-03-16-week2.txt
      └── algorithms/
          └── 2026-03-23-sorting.txt
`);
}
// ── Main ───────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const options = parseArgs(args);
switch (options.command) {
    case "start":
        if (options.engine === "stream") {
            cmdStartStream(options);
        }
        else {
            cmdStartChunk(options);
        }
        break;
    case "courses":
        cmdCourses();
        break;
    case "lectures":
        cmdLectures(options);
        break;
    case "add-course":
        cmdAddCourse(options);
        break;
    case "files":
        cmdFiles();
        break;
    case "status":
        cmdStatus(options);
        break;
    case "help":
    default:
        showHelp();
        break;
}
//# sourceMappingURL=cli.js.map