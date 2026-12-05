export function showDetail(valid: boolean, closed: boolean, uniqueTask: boolean, dirty: boolean): boolean {
  return !closed && uniqueTask && (valid || dirty);
}
