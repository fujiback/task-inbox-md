module detail {
  var materialized: bool
  var body: int
  var base: int
  var properties: int
  var inPane: bool
  var operation: str
  var saved: bool
  var previousBody: int
  var previousProperties: int

  action init = all {
    materialized' = false, body' = 0, base' = -1, properties' = 0,
    inPane' = false, operation' = "init", saved' = false,
    previousBody' = 0, previousProperties' = 0,
  }

  action step = {
    nondet chosen = Set("open", "external-body", "external-property", "pane", "save", "nested-open").oneOf()
    val canSave = materialized and not(inPane) and base == body
    all {
      operation' = chosen,
      materialized' = (materialized or chosen == "open"),
      body' = if (materialized and chosen == "external-body" or chosen == "save" and canSave) body + 1 else body,
      base' = if (chosen == "open") body else if (chosen == "save" and canSave) body + 1 else base,
      properties' = if (materialized and chosen == "external-property") properties + 1 else properties,
      inPane' = if (materialized and chosen == "pane") not(inPane) else inPane,
      saved' = (chosen == "save" and canSave),
      previousBody' = body,
      previousProperties' = properties,
    }
  }

  val safety = all {
    not(materialized) implies (body == 0 and base == -1 and properties == 0),
    operation == "save" implies (properties == previousProperties and (not(saved) implies body == previousBody)),
    saved implies (materialized and not(inPane) and body == base and body == previousBody + 1),
    operation == "open" implies (materialized and body == previousBody and body == base),
    operation == "nested-open" implies (body == previousBody and properties == previousProperties),
  }
}
