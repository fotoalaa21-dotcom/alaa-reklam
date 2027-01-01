import * as React from "react"
import { ChevronDown } from "lucide-react"
import { cn } from "../../lib/utils"

const CONTROL_BASE =
  "flex w-full rounded-xl border border-zinc-200 bg-zinc-50/70 text-sm font-medium text-zinc-900 placeholder:text-zinc-400 transition-colors duration-150 focus:bg-white focus:border-orange-500 focus:outline-hidden focus:ring-2 focus:ring-orange-500/20 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 text-start"

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  controlSize?: "sm" | "default" | "lg"
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, controlSize = "default", ...props }, ref) => {
    const sizeClasses =
      controlSize === "sm"
        ? "h-9 px-3 text-xs"
        : controlSize === "lg"
          ? "h-12 px-4 text-sm"
          : "h-11 px-3.5 text-sm"

    return (
      <input
        type={type}
        className={cn(
          CONTROL_BASE,
          sizeClasses,
          "file:border-0 file:bg-transparent file:text-sm file:font-bold",
          className
        )}
        ref={ref}
        {...props}
      />
    )
  }
)
Input.displayName = "Input"

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        className={cn(
          CONTROL_BASE,
          "min-h-[104px] px-3.5 py-2.5 leading-relaxed resize-y",
          className
        )}
        ref={ref}
        {...props}
      />
    )
  }
)
Textarea.displayName = "Textarea"

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  controlSize?: "sm" | "default" | "lg"
  wrapperClassName?: string
}

const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, wrapperClassName, controlSize = "default", children, ...props }, ref) => {
    const sizeClasses =
      controlSize === "sm"
        ? "h-9 ps-3 pe-8 text-xs"
        : controlSize === "lg"
          ? "h-12 ps-4 pe-10 text-sm"
          : "h-11 ps-3.5 pe-9 text-sm"

    return (
      <div className={cn("relative w-full", wrapperClassName)}>
        <select
          ref={ref}
          className={cn(
            CONTROL_BASE,
            sizeClasses,
            "appearance-none cursor-pointer font-semibold",
            className
          )}
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="w-4 h-4 text-zinc-400 pointer-events-none absolute end-3 top-1/2 -translate-y-1/2"
        />
      </div>
    )
  }
)
Select.displayName = "Select"

export { Input, Textarea, Select }
