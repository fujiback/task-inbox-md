module detail_visibility {
  var valid: bool
  var closed: bool
  var unique: bool
  var dirty: bool
  var hasBody: bool
  var opened: bool
  var visible: bool

  action init = all {
    valid' = false, closed' = false, unique' = true, dirty' = false, hasBody' = false, opened' = false, visible' = false,
  }

  action step = {
    nondet v = Set(true, false).oneOf()
    nondet c = Set(true, false).oneOf()
    nondet u = Set(true, false).oneOf()
    nondet d = Set(true, false).oneOf()
    nondet b = Set(true, false).oneOf()
    nondet o = Set(true, false).oneOf()
    all {
      valid' = v, closed' = c, unique' = u, dirty' = d, hasBody' = b, opened' = o,
      visible' = (not(c) and u and (d or (v and (b or o)))),
    }
  }

  val safety = all {
    visible implies (not(closed) and unique and (dirty or (valid and (hasBody or opened)))),
    (not(closed) and unique and (dirty or (valid and (hasBody or opened)))) implies visible,
  }
}
