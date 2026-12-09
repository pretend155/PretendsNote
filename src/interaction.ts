export function releaseTextInteraction() {
  const active = document.activeElement;
  if (active instanceof HTMLElement && active !== document.body) active.blur();
  window.getSelection()?.removeAllRanges();
}
