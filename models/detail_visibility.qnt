module detail_visibility {
  var valid: bool
  var closed: bool
  var unique: bool
  var dirty: bool
  var visible: bool

  action init = all {
    valid' = false, closed' = false, unique' = true, dirty' = false, visible' = false,
  }

  action step = {
    nondet v = Set(true, false).oneOf()
    nondet c = Set(true, false).oneOf()
    nondet u = Set(true, false).oneOf()
    nondet d = Set(true, false).oneOf()
    all {
      valid' = v, closed' = c, unique' = u, dirty' = d,
      visible' = (not(c) and u and (v or d)),
    }
  }

  val safety = all {
    visible implies (not(closed) and unique and (valid or dirty)),
    (not(closed) and unique and (valid or dirty)) implies visible,
  }
}
