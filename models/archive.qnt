module archive {
  // -1 means absent; 0/1 represent distinct source block contents.
  var source: int
  var destination: int
  var journal: int
  var phase: str
  var op: str

  action init = all {
    source' = 0, destination' = -1, journal' = -1, phase' = "none", op' = "init"
  }

  val eligible = source >= 0 and (destination == -1 or
    (journal == source and destination == source and phase == "copied"))

  action attempt = all {
    op' = "archive",
    source' = if (eligible) -1 else source,
    destination' = if (source >= 0 and destination == -1) source else destination,
    journal' = if (eligible) -1 else journal,
    phase' = if (eligible) "none" else phase,
  }

  action failDestination = all {
    source >= 0 and destination == -1,
    op' = "failDestination", source' = source, destination' = destination,
    journal' = if (source >= 0 and destination == -1) source else journal,
    phase' = "prepared",
  }

  action failSource = all {
    op' = "failSource", source' = source,
    destination' = if (source >= 0 and destination == -1) source else destination,
    journal' = if (source >= 0 and destination == -1) source else journal,
    phase' = if (eligible) "copied" else phase,
  }

  action failCleanup = all {
    eligible,
    op' = "failCleanup", source' = -1,
    destination' = if (destination == -1) source else destination,
    journal' = source, phase' = "deleting",
  }

  action foreignDuplicate = all {
    source >= 0 and destination == -1,
    op' = "foreignDuplicate", source' = source, destination' = source,
    journal' = journal, phase' = phase,
  }

  action edit = all {
    op' = "edit", source' = if (source >= 0) 1 - source else source,
    destination' = destination, journal' = journal, phase' = phase,
  }

  action undo = all {
    op' = "undo", source' = if (source == -1) destination else source,
    destination' = destination, journal' = journal, phase' = phase,
  }

  action restart = all {
    op' = "restart", source' = source, destination' = destination, journal' = journal, phase' = phase,
  }

  action step = any { attempt, failDestination, failSource, failCleanup, foreignDuplicate, edit, undo, restart }
  val safety = all {
    source >= 0 or destination >= 0,
    Set(-1, 0, 1).contains(source),
    Set(-1, 0, 1).contains(destination),
    Set(-1, 0, 1).contains(journal),
    Set("none", "prepared", "copied", "deleting").contains(phase),
    (journal == -1) == (phase == "none"),
    (phase == "copied" or phase == "deleting") implies destination >= 0,
  }
}
