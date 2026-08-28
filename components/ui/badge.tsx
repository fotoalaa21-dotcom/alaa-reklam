import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "../../lib/utils"

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-extrabold transition-colors focus:outline-hidden focus:ring-2 focus:ring-orange-500 focus:ring-offset-2",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-orange-500 text-white shadow-xs hover:bg-orange-600",
        secondary:
          "border-transparent bg-orange-100 text-orange-700 dark:bg-slate-800 dark:text-orange-400 hover:bg-orange-200",
        destructive:
          "border-transparent bg-red-500 text-white shadow-xs hover:bg-red-600",
        outline: "border-orange-200 text-orange-700 dark:border-orange-500/30 dark:text-orange-400",
        success: "border-transparent bg-emerald-500 text-white shadow-xs",
        amber: "border-transparent bg-amber-500 text-slate-950 font-black shadow-xs",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {
  className?: string;
  children?: React.ReactNode;
}



function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}

export { Badge, badgeVariants }
