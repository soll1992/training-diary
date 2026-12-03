const maxPhotoSide = 2048

export const toPhotoJpeg = async (file: File) => {
  const source = URL.createObjectURL(file)
  const image = new Image()

  try {
    image.src = source
    await image.decode()

    const scale = Math.min(1, maxPhotoSide / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Не удалось подготовить фото')

    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)

    const photo = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88))
    if (photo?.type !== 'image/jpeg' || photo.size === 0) throw new Error('Не удалось преобразовать фото в JPEG')

    return photo
  } finally {
    URL.revokeObjectURL(source)
  }
}
