module inline_navigation {
  var focused: bool
  var selected: bool
  var empty: bool
  var finalLine: bool
  var edgeLine: bool
  var edgeBoundary: bool
  var modified: bool
  var composing: bool
  var multi: bool
  var show: bool
  var exit: bool

  action init = all {
    focused' = false, selected' = false, empty' = true, finalLine' = false, edgeLine' = false, edgeBoundary' = false,
    modified' = false, composing' = false, multi' = false, show' = false, exit' = false,
  }

  action step = {
    nondet f = Set(true, false).oneOf()
    nondet s = Set(true, false).oneOf()
    nondet e = Set(true, false).oneOf()
    nondet l = Set(true, false).oneOf()
    nondet b = Set(true, false).oneOf()
    nondet m = Set(true, false).oneOf()
    nondet c = Set(true, false).oneOf()
    nondet n = Set(true, false).oneOf()
    all {
      focused' = f, selected' = s, empty' = e, finalLine' = (l and b), edgeLine' = l, edgeBoundary' = b,
      modified' = m, composing' = c, multi' = n,
      show' = (f and s), exit' = (e and l and b and not(m) and not(c) and not(n)),
    }
  }

  val safety = all {
    show == (focused and selected),
    finalLine == (edgeLine and edgeBoundary),
    exit == (empty and finalLine and not(modified) and not(composing) and not(multi)),
  }
}
