import type { LucideIcon } from "lucide-react";
import { IconBadge, type IconTone } from "./IconBadge";

interface EmptyStateProps {
  icon: LucideIcon;
  tone?: IconTone;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function EmptyState({
  icon,
  tone = "emerald",
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <div className="empty-state">
      <IconBadge icon={icon} tone={tone} size="lg" rounded />
      <h3>{title}</h3>
      <p>{description}</p>
      {action ? <div style={{ marginTop: "6px" }}>{action}</div> : null}
    </div>
  );
}
