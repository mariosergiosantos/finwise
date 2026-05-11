# Money And Dates

Money:

- Prisma models use `Decimal` for money.
- Preserve precision during persistence and calculations.
- Be explicit when converting values for API responses.
- Do not mix cents and reais in the same function without clear naming.

Dates:

- Use `transactionDate` for transaction occurrence.
- Use `billingDate` for invoice/month grouping where applicable.
- Month/year filters should use inclusive start and exclusive next-month end.
- Avoid timezone-sensitive string parsing unless tested.
