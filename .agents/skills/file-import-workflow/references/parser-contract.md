# Parser Contract

Parser output should normalize to:

```ts
{
  description: string;
  amount: number;
  date?: string;
}
```

Rules:

- Skip rows with missing description or unparseable amount.
- Normalize dates to stable API format where possible.
- Use conservative fallback dates and log concise warnings.
- Keep PDF parsing and CSV parsing independently testable.
- Add fixtures for new bank/export formats.
