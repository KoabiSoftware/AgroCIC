export function isRemoteCourseImage(image:string):boolean {
  return image.startsWith("https://") || /^http:\/\/(localhost|127\.0\.0\.1):[0-9]+\/storage\/v1\/object\/public\/agrocic-landing\/resources\/[0-9a-f-]+\.webp$/.test(image);
}

export function courseImagePath(image?:string) {
  return image && isRemoteCourseImage(image) ? image : `/images/${image || "farmer.webp"}`;
}
