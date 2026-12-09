import * as React from 'react'
import { cn } from '@/lib/utils'

const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, step, inputMode, ...props }, ref) => {
    const isNumber = type === 'number'

    return (
      <input
        type={type}
        // Number inputs always step by 1 (arrow keys and spinner), while
        // `step="any"` still allows users to type decimal values manually.
        step={isNumber ? 'any' : step}
        inputMode={isNumber ? (inputMode ?? 'decimal') : inputMode}
        className={cn(
          'flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm leading-relaxed shadow-xs transition-all duration-150 ease-out file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground hover:border-border focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50',
          className,
        )}
        ref={ref}
        {...props}
      />
    )
  },
)
Input.displayName = 'Input'

export { Input }
