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
  title?: string;
}

export function IconBadge({
  icon: Icon,
  tone = "emerald",
  size = "md",
  rounded = false,
  title,
}: IconBadgeProps) {
  const iconPx = size === "sm" ? 17 : size === "lg" ? 26 : 22;
  const classes = [
    "icon-badge",
    `icon-badge--${tone}`,
    size === "sm" ? "icon-badge--sm" : size === "lg" ? "icon-badge--lg" : "",
    rounded ? "icon-badge--round" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <span className={classes} title={title} aria-hidden={!title}>
      <Icon size={iconPx} strokeWidth={2.25} />
    </span>
  );
}
