export type TCatalogExercise = {
  id: string
  name: string
  hidden?: boolean
}

export type TExercisePhoto = {
  catalogId: string
  image: Blob
}

export type TWorkoutSet = {
  id: string
  weightKg: number | null
  reps: number | null
  completed: boolean
}

export type TWorkoutExercise = {
  catalogId: string
  note: string
  sets: TWorkoutSet[]
}

export type TWorkoutRest = {
  durationSeconds: number
  current: { endsAt: number; setId: string } | null
}

type TWorkout = {
  id: string
  name: string
  startedAt: number
}

export type TActiveWorkout = TWorkout & {
  exercises: TWorkoutExercise[]
  rest: TWorkoutRest
}

export type TCompletedWorkout = TWorkout & {
  completedAt: number
  exercises: (TWorkoutExercise & { name: string })[]
}

export const createActiveWorkout = (name = '', exercises: TWorkoutExercise[] = []): TActiveWorkout => ({
  id: crypto.randomUUID(),
  name,
  startedAt: Date.now(),
  exercises,
  rest: { durationSeconds: 90, current: null },
})
