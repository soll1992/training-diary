import type { TWorkoutDiaryController } from '@/hooks/useWorkoutDiary'

import { WorkoutEntry } from '@/components/WorkoutEntry'

type Props = { diary: TWorkoutDiaryController }

export const HomePage = ({ diary }: Props) => (
  <>
    <h1 id="page-title">Дневник тренировок</h1>
    <WorkoutEntry diary={diary} />
  </>
)
