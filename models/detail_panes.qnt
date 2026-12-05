module detail_panes {
  var paneOpen: bool
  var disk: int
  var pane: int
  var base: int
  var operation: str
  var saved: bool
  var oldDisk: int
  var oldPane: int

  action init = all {
    paneOpen' = false, disk' = 0, pane' = 0, base' = 0,
    operation' = "init", saved' = false, oldDisk' = 0, oldPane' = 0,
  }

  action step = {
    nondet op = Set("open", "pane-edit", "inline-save", "external", "flush", "close", "observe").oneOf()
    val current = if (paneOpen) pane else disk
    val save = op == "inline-save" and current == base
    all {
      operation' = op,
      paneOpen' = if (op == "open") true else if (op == "close") false else paneOpen,
      disk' = if (paneOpen and (op == "flush" or op == "close")) pane
        else if (not(paneOpen) and (op == "external" or save)) disk + 1 else disk,
      pane' = if (op == "open" and not(paneOpen)) disk
        else if (paneOpen and (op == "pane-edit" or save)) pane + 1 else pane,
      base' = if (op == "observe") current else if (save) current + 1 else base,
      saved' = save,
      oldDisk' = disk,
      oldPane' = pane,
    }
  }

  val safety = all {
    operation == "pane-edit" and paneOpen implies disk == oldDisk,
    operation == "inline-save" and not(saved) implies (disk == oldDisk and pane == oldPane),
    saved and paneOpen implies (disk == oldDisk and pane == oldPane + 1 and base == pane),
    saved and not(paneOpen) implies (disk == oldDisk + 1 and base == disk),
  }
}
