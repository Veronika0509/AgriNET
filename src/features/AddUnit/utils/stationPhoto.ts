/** Longest side of the saved station photo, in pixels. */
const MAX_SIDE = 1600
const JPEG_QUALITY = 0.8

/**
 * The station photo as the API wants it: a "data:image/jpeg;base64,..." string, scaled down so a
 * 12-megapixel camera shot doesn't make the request huge.
 */
export const photoFileToJpegDataUrl = async (file: File): Promise<string> => {
  const url = URL.createObjectURL(file)
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error("Could not read the photo"))
      img.src = url
    })
    const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(image.naturalWidth * scale)
    canvas.height = Math.round(image.naturalHeight * scale)
    const context = canvas.getContext("2d")
    if (!context) throw new Error("Could not process the photo")
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL("image/jpeg", JPEG_QUALITY)
  } finally {
    URL.revokeObjectURL(url)
  }
}
