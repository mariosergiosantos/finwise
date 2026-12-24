import * as React from "react"
import { Input } from "@/components/ui/input"

export interface DateInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange"> {
  value?: string
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void
  /** Hora (HH:MM) mostrada junto da data enquanto o campo não está em edição (ex.: hora do lançamento no modal). */
  time?: string
}

export const DateInput = React.forwardRef<HTMLInputElement, DateInputProps>(
  ({ className, value, onChange, time, onFocus, onBlur, ...props }, ref) => {
    const [displayValue, setDisplayValue] = React.useState("")
    const [focused, setFocused] = React.useState(false)

    React.useEffect(() => {
      if (value) {
        // Aceita tambem o timestamp completo ("2027-11-30T00:00:00.000Z"): so a parte da data conta.
        const parts = value.slice(0, 10).split("-")
        if (parts.length === 3) {
          setDisplayValue(`${parts[2]}/${parts[1]}/${parts[0]}`)
        } else {
          setDisplayValue(value)
        }
      } else {
        setDisplayValue("")
      }
    }, [value])

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      let val = e.target.value.replace(/\D/g, "")
      if (val.length > 8) val = val.slice(0, 8)

      let formatted = val
      if (val.length > 4) {
        formatted = `${val.slice(0, 2)}/${val.slice(2, 4)}/${val.slice(4)}`
      } else if (val.length > 2) {
        formatted = `${val.slice(0, 2)}/${val.slice(2)}`
      }

      setDisplayValue(formatted)

      if (onChange) {
        if (formatted.length === 10) {
          const parts = formatted.split("/")
          if (parts.length === 3) {
            const isoDate = `${parts[2]}-${parts[1]}-${parts[0]}`
            const syntheticEvent = {
              ...e,
              target: {
                ...e.target,
                value: isoDate,
                name: e.target.name
              },
            }
            onChange(syntheticEvent as React.ChangeEvent<HTMLInputElement>)
          }
        } else if (formatted.length === 0) {
          const syntheticEvent = {
            ...e,
            target: {
              ...e.target,
              value: "",
              name: e.target.name
            },
          }
          onChange(syntheticEvent as React.ChangeEvent<HTMLInputElement>)
        }
      }
    }

    const showTime = !focused && !!time && displayValue.length === 10
    const shownValue = showTime ? `${displayValue} ${time}` : displayValue

    return (
      <Input
        type="text"
        placeholder="DD/MM/AAAA"
        value={shownValue}
        onChange={handleChange}
        onFocus={(e) => {
          setFocused(true)
          onFocus?.(e)
        }}
        onBlur={(e) => {
          setFocused(false)
          onBlur?.(e)
        }}
        maxLength={showTime ? 16 : 10}
        title={time ? `HH:MM do lançamento: ${time}` : undefined}
        className={className}
        ref={ref}
        {...props}
      />
    )
  }
)
DateInput.displayName = "DateInput"
