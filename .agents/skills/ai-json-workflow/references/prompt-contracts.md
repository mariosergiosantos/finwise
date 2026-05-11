# Prompt Contracts

Prompt requirements:

- State the role briefly.
- State the input data.
- State hard constraints, especially "use only these categories" or "do not invent".
- State the exact JSON shape.
- For arrays, require stable ordering or an `index` field.
- For confidence, require a number from 0 to 1.
- Ask for JSON only, without markdown or explanation.

Avoid:

- Asking the model to browse or verify facts unless the runtime actually has a browsing-capable tool.
- Persisting or logging full prompt text.
- Using natural-language output when code expects JSON.
