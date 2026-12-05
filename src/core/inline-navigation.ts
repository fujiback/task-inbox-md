export function exposeSelection(focused: boolean, selected: boolean): boolean {
  return focused && selected;
}

export function leavesDetail(selectionCount: number, empty: boolean, finalVisualLine: boolean, modified: boolean, composing: boolean): boolean {
  return selectionCount === 1 && empty && finalVisualLine && !modified && !composing;
}
