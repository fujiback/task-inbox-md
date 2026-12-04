module lifecycle {
  var status: str
  var started: int
  var completed: int
  var cancelled: int
  var clock: int
  var target: str

  action init = all {
    status' = "TODO", started' = -1, completed' = -1,
    cancelled' = -1, clock' = 0, target' = "TODO"
  }

  action step = {
    nondet chosen = Set("TODO", "WIP", "DONE", "CANCELLED").oneOf()
    all {
      target' = chosen,
      clock' = clock + 1,
      status' = chosen,
      started' = if (chosen == status) started
        else if (chosen == "TODO") -1
        else if (chosen == "WIP" and started == -1) clock + 1
        else started,
      completed' = if (chosen == status) completed
        else if (chosen == "DONE") clock + 1 else -1,
      cancelled' = if (chosen == status) cancelled
        else if (chosen == "CANCELLED") clock + 1 else -1,
    }
  }

  val safety = all {
    status == "TODO" implies (started == -1 and completed == -1 and cancelled == -1),
    status == "WIP" implies (started >= 0 and completed == -1 and cancelled == -1),
    status == "DONE" implies (completed >= 0 and cancelled == -1),
    status == "CANCELLED" implies (cancelled >= 0 and completed == -1),
    started <= clock and completed <= clock and cancelled <= clock,
  }
}
