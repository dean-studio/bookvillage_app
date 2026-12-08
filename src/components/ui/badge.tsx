import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

// B안: 알약 + 검정 테두리 + 파스텔 면. 상태 뱃지는 success·info·warning·pending·destructive 를 쓴다.
const badgeVariants = cva(
  "group/badge inline-flex h-6 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-line px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:ring-[3px] focus-visible:ring-brand has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a]:hover:bg-primary/85",
        secondary: "bg-card text-card-foreground [a]:hover:bg-accent",
        destructive: "bg-pastel-pink text-black [a]:hover:brightness-95",
        outline: "bg-transparent text-foreground [a]:hover:bg-accent",
        ghost:
          "border-transparent text-muted-foreground hover:bg-secondary",
        link: "border-transparent text-foreground underline underline-offset-4",
        // 추가 (B안 상태 색)
        success: "bg-pastel-sage text-black",
        info: "bg-pastel-blue text-black",
        warning: "bg-pastel-yellow text-black",
        pending: "bg-pastel-lilac text-black",
        brand: "bg-brand text-brand-foreground",
        muted: "border-panel-border bg-panel text-muted-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant }), className),
      },
      props
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  })
}

export { Badge, badgeVariants }
