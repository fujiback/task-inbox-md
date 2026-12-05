export function showDetail(valid: boolean, closed: boolean, uniqueTask: boolean, dirty: boolean, hasBody: boolean, opened: boolean): boolean {
  return !closed && uniqueTask && (dirty || (valid && (hasBody || opened)));
}
