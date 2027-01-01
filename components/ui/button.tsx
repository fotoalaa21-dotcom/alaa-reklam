import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "../../lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl font-bold leading-none transition-all duration-150 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 [&_i]:shrink-0 [&_i]:leading-none cursor-pointer active:scale-[0.98] select-none shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-orange-600 text-white border border-orange-600 shadow-xs hover:bg-orange-700 hover:border-orange-700",
        primary:
          "bg-orange-600 text-white border border-orange-600 shadow-xs hover:bg-orange-700 hover:border-orange-700",
        dark:
          "bg-zinc-900 text-white border border-zinc-900 shadow-xs hover:bg-zinc-800 hover:border-zinc-800",
        soft:
          "bg-orange-50 text-orange-700 border border-orange-200/90 hover:bg-orange-100 hover:border-orange-300",
        secondary:
          "bg-zinc-100 text-zinc-800 border border-zinc-200/80 hover:bg-zinc-200/80 hover:text-zinc-950 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-700 dark:hover:bg-slate-700",
        outline:
          "bg-white text-zinc-800 border border-zinc-200 shadow-2xs hover:bg-zinc-50 hover:border-zinc-300 hover:text-zinc-950 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700/80",
        ghost:
          "bg-transparent text-zinc-700 border border-transparent hover:bg-zinc-100 hover:text-zinc-950 dark:text-slate-200 dark:hover:bg-slate-800",
        destructive:
          "bg-rose-600 text-white border border-rose-600 shadow-xs hover:bg-rose-700 hover:border-rose-700",
        success:
          "bg-emerald-600 text-white border border-emerald-600 shadow-xs hover:bg-emerald-700 hover:border-emerald-700",
        link:
          "text-orange-600 underline-offset-4 hover:underline border-0 bg-transparent h-auto px-0 dark:text-orange-400",
      },
      size: {
        sm: "h-9 px-3.5 text-xs rounded-xl",
        default: "h-11 px-5 text-sm rounded-xl",
        md: "h-11 px-5 text-sm rounded-xl",
        lg: "h-12 px-6 text-sm sm:text-[15px] rounded-xl",
        icon: "h-10 w-10 p-0 rounded-xl",
        "icon-sm": "h-9 w-9 p-0 rounded-xl",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, children, ...props }, ref) => {
    if (asChild && React.isValidElement(children)) {
      return React.cloneElement(children as React.ReactElement<any>, {
        className: cn(buttonVariants({ variant, size }), (children.props as any)?.className, className),
        ref,
        ...props,
      })
    }

    return (
      <button
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      >
        {children}
      </button>
    )
  }
)
Button.displayName = "Button"

export interface ButtonGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Use equal columns when sibling actions belong to a symmetric group */
  equalWidth?: boolean
  /** Alignment when not equalWidth */
  align?: "start" | "center" | "end"
}

const ButtonGroup = React.forwardRef<HTMLDivElement, ButtonGroupProps>(
  ({ className, equalWidth = false, align = "center", ...props }, ref) => {
    const alignClass =
      align === "start"
        ? "justify-start"
        : align === "end"
          ? "justify-end"
          : "justify-center"

    return (
      <div
        ref={ref}
        className={cn(
          equalWidth
            ? "grid grid-cols-1 sm:grid-flow-col sm:auto-cols-fr items-stretch gap-2.5 sm:gap-3"
            : "flex flex-col sm:flex-row sm:flex-wrap items-stretch gap-2.5 sm:gap-3",
          !equalWidth && alignClass,
          className
        )}
        {...props}
      />
    )
  }
)
ButtonGroup.displayName = "ButtonGroup"

export { Button, ButtonGroup, buttonVariants }
