import React from "react";

interface SummaryCardProps {
  label: string;
  value: string | number;
  subtext?: string;
  tone?: "default" | "accent" | "warning" | "danger" | "success";
  active?: boolean;
  onClick?: () => void;
}

export function SummaryCard({
  label,
  value,
  subtext,
  tone = "default",
  active = false,
  onClick,
}: SummaryCardProps) {
  const classes = [
    "card",
    "summary-card",
    `summary-card--${tone}`,
    onClick ? "summary-card--clickable" : "",
    active ? "summary-card--active" : "",
  ]
    .filter(Boolean)
    .join(" ");

  if (onClick) {
    return (
      <button type="button" className={classes} onClick={onClick}>
        <span className="summary-label">{label}</span>
        <strong className="summary-value">{value}</strong>
        {subtext ? <span className="summary-subtext">{subtext}</span> : null}
      </button>
    );
  }

  return (
    <div className={classes}>
      <span className="summary-label">{label}</span>
      <strong className="summary-value">{value}</strong>
      {subtext ? <span className="summary-subtext">{subtext}</span> : null}
    </div>
  );
}
