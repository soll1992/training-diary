import type { TActiveWorkout, TCatalogExercise, TCompletedWorkout, TExercisePhoto } from './diaryModel'

import { validateBackup } from './backupValidation'
import { withDatabase } from './workoutDiary'

export type TDiaryBackup = {
  catalog: TCatalogExercise[]
  photos: TExercisePhoto[]
  activeWorkout: TActiveWorkout | null
  history: TCompletedWorkout[]
}

const stores = ['catalog', 'photos', 'activeWorkout', 'history'] as const
const jpegType = 'image/jpeg'

const readBackupSnapshot = () =>
  withDatabase((database) =>
    database.read(stores, async ({ catalog, photos, activeWorkout, history }): Promise<TDiaryBackup> => {
      const [exercises, images, workout, records] = await Promise.all([
        catalog.list(),
        photos.list(),
        activeWorkout.get(),
        history.list(),
      ])
      return { catalog: exercises, photos: images, activeWorkout: workout ?? null, history: records }
    }),
  )

const encodePhoto = async ({ catalogId, image }: TExercisePhoto) => {
  const bytes = new Uint8Array(await image.arrayBuffer())
  const chunkSize = 8192
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCodePoint(...bytes.subarray(offset, offset + chunkSize))
  }
  return { catalogId, mimeType: jpegType, base64: btoa(binary) }
}

export const exportDiaryBackup = async (preparePhoto?: (image: Blob) => Promise<Blob>) => {
  const { catalog, photos, activeWorkout, history } = await readBackupSnapshot()
  const images = []
  for (const photo of photos) {
    const image = preparePhoto ? await preparePhoto(photo.image) : photo.image
    images.push(await encodePhoto({ catalogId: photo.catalogId, image }))
  }
  return JSON.stringify({ schemaVersion: 1, catalog, photos: images, activeWorkout, history })
}

const decodePhoto = async ({ catalogId, base64 }: { catalogId: string; base64: string }): Promise<TExercisePhoto> => {
  const errorMessage = 'Копия содержит повреждённое фото JPEG.'
  try {
    const binary = atob(base64)
    if (!binary.startsWith('\u00FF\u00D8\u00FF') || !binary.endsWith('\u00FF\u00D9') || btoa(binary) !== base64) {
      throw new Error(errorMessage)
    }
    const image = new Blob([Uint8Array.from(binary, (byte) => byte.codePointAt(0) ?? 0)], { type: jpegType })
    const url = URL.createObjectURL(image)
    try {
      const preview = new Image()
      preview.src = url
      await preview.decode()
    } finally {
      URL.revokeObjectURL(url)
    }
    return { catalogId, image }
  } catch {
    throw new Error(errorMessage)
  }
}

export const parseDiaryBackup = async (json: string): Promise<TDiaryBackup> => {
  let input: unknown
  try {
    input = JSON.parse(json)
  } catch {
    throw new Error('Файл не содержит корректный JSON.')
  }

  const { photos, ...backup } = validateBackup(input)
  const images = []
  for (const photo of photos) images.push(await decodePhoto(photo))
  return { ...backup, photos: images }
}

export const replaceDiaryWithBackup = (backup: TDiaryBackup) =>
  withDatabase((database) =>
    database.transaction(stores, async ({ catalog, photos, activeWorkout, history }) => {
      await Promise.all([catalog.clear(), photos.clear(), activeWorkout.clear(), history.clear()])
      for (const exercise of backup.catalog) await catalog.put(exercise)
      for (const photo of backup.photos) await photos.put(photo)
      if (backup.activeWorkout) await activeWorkout.create(backup.activeWorkout)
      for (const workout of backup.history) await history.put(workout)
    }),
  )
