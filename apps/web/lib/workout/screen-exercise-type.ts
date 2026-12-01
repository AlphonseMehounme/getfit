import type { Prescription } from '@getfit/domain';
import type { ExerciseMedia } from '@/lib/media/resolve';

/** PRD §6.5: an exercise as the workout screen shows it. Plain TypeScript, so the server and the device store use it. */
export interface WorkoutScreenExercise {
  name: string;
  media: ExerciseMedia;
  cues: string[];
  prescription: Prescription;
  /** D40: what this exercise can be replaced with, and the one in use (D44). */
  substitutes?: readonly { id: string; name: string; media: ExerciseMedia; cues: string[] }[];
  activeSubstituteId?: string | null;
}
