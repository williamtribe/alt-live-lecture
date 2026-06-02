/**
 * Course & Lecture Management
 *
 * Manages courses.json which tracks:
 *   - Courses (subjects) with metadata
 *   - Lectures under each course with transcript file paths
 *
 * Storage: ~/.local/share/alt-live-lecture/courses.json
 */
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
export declare function listCourses(): Promise<Course[]>;
export declare function getCourse(courseId: string): Promise<Course | null>;
export declare function createCourse(id: string, name: string, description?: string): Promise<Course>;
export declare function deleteCourse(courseId: string): Promise<boolean>;
/**
 * Register a new lecture under a course.
 * Creates the course if it doesn't exist (auto-create).
 */
export declare function addLecture(courseId: string, lectureName: string, language: string): Promise<{
    course: Course;
    lecture: Lecture;
    filePath: string;
}>;
/**
 * Get all lectures for a course, with file sizes.
 */
export declare function getCourseLectures(courseId: string): Promise<Lecture[]>;
/**
 * Get the latest lecture across all courses.
 */
export declare function getLatestLecture(): Promise<{
    course: Course;
    lecture: Lecture;
    filePath: string;
} | null>;
/**
 * Search lectures by name across all courses.
 */
export declare function searchLectures(query: string): Promise<Array<{
    course: Course;
    lecture: Lecture;
    filePath: string;
}>>;
/**
 * List all transcript files on disk (including unregistered ones).
 */
export declare function listAllTranscriptFiles(): Promise<Array<{
    course: string;
    file: string;
    path: string;
    size: number;
    modified: string;
}>>;
//# sourceMappingURL=courses.d.ts.map