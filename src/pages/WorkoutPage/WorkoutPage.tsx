import type { TWorkoutDiaryController } from '@/useWorkoutDiary'

import { ActiveWorkout } from '@/components/ActiveWorkout'
import { WorkoutEntry } from '@/components/WorkoutEntry'

type Props = { diary: TWorkoutDiaryController }

export const WorkoutPage = ({ diary }: Props) => {
  const data = diary.load.status === 'ready' ? diary.load.data : undefined

  return (
    <>
      <h1 id="page-title">Тренировка</h1>
      {data?.workout ? (
        <ActiveWorkout key={data.workout.id} diary={diary} workout={data.workout} catalog={data.catalog} />
      ) : (
        <WorkoutEntry diary={diary} />
      )}
    </>
  )
}
