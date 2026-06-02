/**
 * Course & Lecture Management
 *
 * Manages courses.json which tracks:
 *   - Courses (subjects) with metadata
 *   - Lectures under each course with transcript file paths
 *
 * Storage: ~/.local/share/alt-live-lecture/courses.json
 */

import { readFile, writeFile, mkdir, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { existsSync } from "node:fs";
import { DATA_DIR, TRANSCRIPTS_DIR } from "./paths.js";

// ── Types ──────────────────────────────────────────────────────────────

export interface Lecture {
  /** Lecture name/title (e.g. "week3", "sorting-algorithms") */
  name: string;
  /** When this lecture was recorded */
  date: string;
  /** Language used */
  language: string;
  /** Relative path from TRANSCRIPTS_DIR (e.g. "os/2026-03-23-week3.txt") */
  file: string;
  /** File size in bytes (updated on query) */
  size?: number;
}

export interface Course {
  /** Course identifier/slug (e.g. "os", "algorithms") */
  id: string;
  /** Display name (e.g. "Operating Systems") */
  name: string;
  /** Optional description */
  description?: string;
  /** Lectures in this course */
  lectures: Lecture[];
  /** When this course was created */
  createdAt: string;
}

export interface CoursesData {
  courses: Course[];
}

// ── Paths ──────────────────────────────────────────────────────────────

const COURSES_FILE = join(DATA_DIR, "courses.json");

// ── Read/Write ─────────────────────────────────────────────────────────

async function readCourses(): Promise<CoursesData> {
  try {
    const content = await readFile(COURSES_FILE, "utf-8");
    return JSON.parse(content) as CoursesData;
  } catch {
    return { courses: [] };
  }
}

async function writeCourses(data: CoursesData): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(COURSES_FILE, JSON.stringify(data, null, 2), "utf-8");
}

// ── Course Operations ──────────────────────────────────────────────────

export async function listCourses(): Promise<Course[]> {
  const data = await readCourses();
  return data.courses;
}

export async function getCourse(courseId: string): Promise<Course | null> {
  const data = await readCourses();
  return data.courses.find((c) => c.id === courseId) || null;
}

export async function createCourse(
  id: string,
  name: string,
  description?: string,
): Promise<Course> {
  const data = await readCourses();

  if (data.courses.find((c) => c.id === id)) {
    throw new Error(`Course "${id}" already exists`);
  }

  const course: Course = {
    id,
    name,
    description,
    lectures: [],
    createdAt: new Date().toISOString(),
  };

  data.courses.push(course);
  await writeCourses(data);

  // Create course directory
  await mkdir(join(TRANSCRIPTS_DIR, id), { recursive: true });

  return course;
}

export async function deleteCourse(courseId: string): Promise<boolean> {
  const data = await readCourses();
  const idx = data.courses.findIndex((c) => c.id === courseId);
  if (idx === -1) return false;

  data.courses.splice(idx, 1);
  await writeCourses(data);
  return true;
}

// ── Lecture Operations ─────────────────────────────────────────────────

/**
 * Register a new lecture under a course.
 * Creates the course if it doesn't exist (auto-create).
 */
export async function addLecture(
  courseId: string,
  lectureName: string,
  language: string,
): Promise<{ course: Course; lecture: Lecture; filePath: string }> {
  const data = await readCourses();
  let course = data.courses.find((c) => c.id === courseId);

  // Auto-create course if not exists
  if (!course) {
    course = {
      id: courseId,
      name: courseId, // user can rename later
      lectures: [],
      createdAt: new Date().toISOString(),
    };
    data.courses.push(course);
  }

  // Build file path
  const date = new Date().toISOString().slice(0, 10);
  const safeName = lectureName.replace(/[^a-zA-Z0-9가-힣_-]/g, "-");
  const fileName = `${date}-${safeName}.txt`;
  const relPath = join(courseId, fileName);
  const absPath = join(TRANSCRIPTS_DIR, relPath);

  // Ensure directory
  await mkdir(join(TRANSCRIPTS_DIR, courseId), { recursive: true });

  const lecture: Lecture = {
    name: lectureName,
    date,
    language,
    file: relPath,
  };

  course.lectures.push(lecture);
  await writeCourses(data);

  return { course, lecture, filePath: absPath };
}

/**
 * Get all lectures for a course, with file sizes.
 */
export async function getCourseLectures(
  courseId: string,
): Promise<Lecture[]> {
  const course = await getCourse(courseId);
  if (!course) return [];

  // Enrich with file sizes
  const enriched: Lecture[] = [];
  for (const lec of course.lectures) {
    const absPath = join(TRANSCRIPTS_DIR, lec.file);
    let size = 0;
    try {
      const s = await stat(absPath);
      size = s.size;
    } catch {
      // file may not exist yet
    }
    enriched.push({ ...lec, size });
  }

  return enriched;
}

/**
 * Get the latest lecture across all courses.
 */
export async function getLatestLecture(): Promise<{
  course: Course;
  lecture: Lecture;
  filePath: string;
} | null> {
  const data = await readCourses();

  let latest: { course: Course; lecture: Lecture; date: string } | null =
    null;

  for (const course of data.courses) {
    for (const lecture of course.lectures) {
      if (!latest || lecture.date > latest.date) {
        latest = { course, lecture, date: lecture.date };
      }
    }
  }

  if (!latest) return null;

  return {
    course: latest.course,
    lecture: latest.lecture,
    filePath: join(TRANSCRIPTS_DIR, latest.lecture.file),
  };
}

/**
 * Search lectures by name across all courses.
 */
export async function searchLectures(
  query: string,
): Promise<Array<{ course: Course; lecture: Lecture; filePath: string }>> {
  const data = await readCourses();
  const q = query.toLowerCase();
  const results: Array<{
    course: Course;
    lecture: Lecture;
    filePath: string;
  }> = [];

  for (const course of data.courses) {
    for (const lecture of course.lectures) {
      if (
        lecture.name.toLowerCase().includes(q) ||
        course.id.toLowerCase().includes(q) ||
        course.name.toLowerCase().includes(q)
      ) {
        results.push({
          course,
          lecture,
          filePath: join(TRANSCRIPTS_DIR, lecture.file),
        });
      }
    }
  }

  return results;
}

/**
 * List all transcript files on disk (including unregistered ones).
 */
export async function listAllTranscriptFiles(): Promise<
  Array<{ course: string; file: string; path: string; size: number; modified: string }>
> {
  const results: Array<{
    course: string;
    file: string;
    path: string;
    size: number;
    modified: string;
  }> = [];

  if (!existsSync(TRANSCRIPTS_DIR)) return results;

  const entries = await readdir(TRANSCRIPTS_DIR, { withFileTypes: true });

  for (const entry of entries) {
    if (entry.isDirectory()) {
      // Course directory
      const courseDir = join(TRANSCRIPTS_DIR, entry.name);
      const files = await readdir(courseDir);
      for (const f of files) {
        if (f.endsWith(".txt")) {
          const fullPath = join(courseDir, f);
          const s = await stat(fullPath);
          results.push({
            course: entry.name,
            file: f,
            path: fullPath,
            size: s.size,
            modified: s.mtime.toISOString(),
          });
        }
      }
    } else if (entry.name.endsWith(".txt")) {
      // Root-level transcript (legacy / uncategorized)
      const fullPath = join(TRANSCRIPTS_DIR, entry.name);
      const s = await stat(fullPath);
      results.push({
        course: "(uncategorized)",
        file: entry.name,
        path: fullPath,
        size: s.size,
        modified: s.mtime.toISOString(),
      });
    }
  }

  results.sort(
    (a, b) =>
      new Date(b.modified).getTime() - new Date(a.modified).getTime(),
  );

  return results;
}
