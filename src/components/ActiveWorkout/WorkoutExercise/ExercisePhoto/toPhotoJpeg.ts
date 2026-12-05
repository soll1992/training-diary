const maxPhotoSide = 768
const maxPhotoBytes = 80 * 1024
const jpegType = 'image/jpeg'

export const toPhotoJpeg = async (file: Blob) => {
  const source = URL.createObjectURL(file)
  const image = new Image()

  try {
    image.src = source
    await image.decode()

    const longestSide = Math.max(image.naturalWidth, image.naturalHeight)
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Не удалось подготовить фото')

    for (let side = Math.min(longestSide, maxPhotoSide); side > 0; side = Math.floor(side * 0.75)) {
      const scale = side / longestSide
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
      context.fillStyle = '#fff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(image, 0, 0, canvas.width, canvas.height)

      const photo = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, jpegType, 0.78))
      if (photo?.type !== jpegType || photo.size === 0) throw new Error('Не удалось преобразовать фото в JPEG')
      if (photo.size <= maxPhotoBytes) return photo
    }

    throw new Error('Не удалось уменьшить фото')
  } finally {
    URL.revokeObjectURL(source)
  }
}

export const compactLargeExercisePhoto = (image: Blob) =>
  image.size > maxPhotoBytes ? toPhotoJpeg(image).catch(() => image) : Promise.resolve(image)
