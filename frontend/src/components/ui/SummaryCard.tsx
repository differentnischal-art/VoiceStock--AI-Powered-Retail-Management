import React from "react";
import type { LucideIcon } from "lucide-react";
import { IconBadge, type IconTone } from "./IconBadge";

interface SummaryCardProps {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: LucideIcon;
  tone?: "default" | "accent" | "warning" | "danger" | "success";
  active?: boolean;
  onClick?: () => void;
}

function mapIconTone(tone: SummaryCardProps["tone"]): IconTone {
  switch (tone) {
    case "success":
      return "emerald";
    case "warning":
      return "amber";
    case "danger":
      return "rose";
    case "accent":
      return "sky";
    default:
      return "slate";
  }
}

export function SummaryCard({
  label,
  value,
  subtext,
  icon,
  tone = "default",
  active = false,
  onClick,
}: SummaryCardProps) {
  const classes = [
    "card",
    "summary-card",
    onClick ? "summary-card--clickable" : "",
    active ? "summary-card--active" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const content = (
    <>
      <div className="summary-card-head">
        <span className="summary-label">{label}</span>
        {icon ? (
          <IconBadge
            icon={icon}
            tone={mapIconTone(tone)}
            size="sm"
            rounded
            title={label}
          />
        ) : null}
      </div>
      <strong className="summary-value">{value}</strong>
      {subtext ? <span className="summary-subtext">{subtext}</span> : null}
    </>
  );

  if (onClick) {
    return (
      <button type="button" className={classes} onClick={onClick}>
        {content}
      </button>
    );
  }

  return <div className={classes}>{content}</div>;
}
