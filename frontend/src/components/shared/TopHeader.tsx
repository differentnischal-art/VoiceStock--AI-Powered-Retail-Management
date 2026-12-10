import React from "react";
import type { LucideIcon } from "lucide-react";
import { IconBadge, type IconTone } from "../ui/IconBadge";

interface TopHeaderProps {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  iconTone?: IconTone;
  actions?: React.ReactNode;
}

export function TopHeader({
  title,
  subtitle,
  icon,
  iconTone = "emerald",
  actions,
}: TopHeaderProps) {
  return (
    <header className="top-header">
      <div className="top-header-left">
        {icon ? (
          <IconBadge icon={icon} tone={iconTone} size="md" title={title} />
        ) : null}
        <div>
          <h1 className="page-title">{title}</h1>
          {subtitle ? <p className="page-subtitle">{subtitle}</p> : null}
        </div>
      </div>
      {actions ? <div className="header-actions">{actions}</div> : null}
    </header>
  );
}
