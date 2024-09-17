import { cn } from "@/lib/utils"
import * as React from "react"

const P = React.forwardRef<HTMLParagraphElement, React.HTMLAttributes<HTMLParagraphElement>>(
  (props, ref) => {
    return (
      <p
        {...props}
        ref={ref}
        className={cn("leading-7 [&:not(:first-child)]:mt-6", props.className)}
      >
        {props.children}
      </p>
    )
  }
)
P.displayName = "P"

// eslint-disable-next-line react-refresh/only-export-components
export { P }
