import type { HTMLAttributes } from "react";
import { cn } from "../../lib/cn";

export type AvatarProps = HTMLAttributes<HTMLDivElement> & {
  name: string;
  /** When set, shows the image instead of initials (e.g. shop logo). */
  imageUrl?: string | null;
  className?: string;
};

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

export function Avatar({ name, imageUrl, className, ...rest }: AvatarProps) {
  if (imageUrl) {
    return (
      <div
        className={cn(
          "relative flex h-9 w-9 shrink-0 overflow-hidden rounded-full bg-surface ring-1 ring-border",
          className,
        )}
        title={name}
        {...rest}
      >
        <img src={imageUrl} alt="" className="h-full w-full object-cover" />
      </div>
    );
  }
  return (
    <div
      className={cn(
        "flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-label font-semibold text-accent",
        className,
      )}
      title={name}
      {...rest}
    >
      {initials(name)}
    </div>
  );
}
