import type { TActiveWorkoutDiary } from '@/components/ActiveWorkout'
import type { TWorkoutDiaryController } from '@/hooks/useWorkoutDiary'

import { ActiveWorkout } from '@/components/ActiveWorkout'
import { WorkoutEntry } from '@/components/WorkoutEntry'

type Props = { diary: TWorkoutDiaryController }

const hasActiveWorkout = (diary: TWorkoutDiaryController): diary is TActiveWorkoutDiary =>
  diary.load.status === 'ready' && diary.load.data.workout !== undefined

export const WorkoutPage = ({ diary }: Props) => (
  <>
    <h1 id="page-title">Тренировка</h1>
    {hasActiveWorkout(diary) ? (
      <ActiveWorkout key={diary.load.data.workout.id} diary={diary} />
    ) : (
      <WorkoutEntry diary={diary} />
    )}
  </>
)
