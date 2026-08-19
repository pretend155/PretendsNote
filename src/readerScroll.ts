export function nextBackTopVisibility(
  previousTop: number,
  currentTop: number,
  currentlyVisible: boolean,
  threshold = 120,
) {
  if (currentTop <= threshold) return false;
  const delta = currentTop - previousTop;
  if (delta > 3) return true;
  if (delta < -3) return false;
  return currentlyVisible;
}
