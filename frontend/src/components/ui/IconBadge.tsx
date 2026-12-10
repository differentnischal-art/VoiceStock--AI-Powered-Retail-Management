import type { LucideIcon } from "lucide-react";

export type IconTone =
  | "emerald"
  | "amber"
  | "sky"
  | "violet"
  | "rose"
  | "slate";

interface IconBadgeProps {
  icon: LucideIcon;
  tone?: IconTone;
  size?: "sm" | "md" | "lg";
  rounded?: boolean;
}

export function IconBadge({
  icon: Icon,
  tone = "emerald",
  size = "md",
  rounded = false,
}: IconBadgeProps) {
  const iconPx = size === "sm" ? 16 : size === "lg" ? 24 : 20;
  const classes = [
    "icon-badge",
    `icon-badge--${tone}`,
    size === "sm" ? "icon-badge--sm" : size === "lg" ? "icon-badge--lg" : "",
    rounded ? "icon-badge--round" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <span className={classes} aria-hidden="true">
      <Icon size={iconPx} strokeWidth={2.2} />
    </span>
  );
}
