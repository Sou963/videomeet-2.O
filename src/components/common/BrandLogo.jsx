"use client";

import Link from "next/link";

export default function BrandLogo({
  href = "/",
  size = "md",
  showBadge = false,
  theme = "light",
  className = "",
}) {
  const sizeClasses = {
    sm: { mark: "h-7 w-7 rounded-full", icon: "h-3.5 w-3.5", text: "text-[15px]" },
    md: { mark: "h-8 w-8 rounded-full", icon: "h-4 w-4", text: "text-[17px]" },
    lg: { mark: "h-9 w-9 rounded-full", icon: "h-[18px] w-[18px]", text: "text-lg" },
  }[size] || { mark: "h-8 w-8 rounded-full", icon: "h-4 w-4", text: "text-[17px]" };

  const isDark = theme === "dark";

  const content = (
    <div className={`flex items-center gap-2.5 select-none ${className}`}>
      <div
        className={`overflow-hidden ${sizeClasses.mark} shadow-md shadow-sky-500/30`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- tiny brand mark */}
        <img
          src="/logo.png"
          alt=""
          draggable={false}
          className="h-full w-full object-cover"
        />
      </div>

      <span
        className={`font-serif font-semibold tracking-[-0.01em] ${sizeClasses.text} ${
          isDark ? "text-night-ink" : "text-ink"
        }`}
      >
        VideoMeet
      </span>
    </div>
  );

  if (href) {
    return (
      <Link href={href} aria-label="VideoMeet home">
        {content}
      </Link>
    );
  }

  return content;
}
