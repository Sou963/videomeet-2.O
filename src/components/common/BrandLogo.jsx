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
        className={`flex ${sizeClasses.mark} items-center justify-center bg-[linear-gradient(140deg,#38BDF8_0%,#0EA5E9_55%,#0284C7_100%)] shadow-md shadow-sky-500/30`}
      >
        <svg
          viewBox="0 0 24 24"
          className={sizeClasses.icon}
          fill="white"
          aria-hidden="true"
        >
          <rect x="2.5" y="7" width="11.5" height="10" rx="2.5" />
          <path
            d="M15.5 10 21 7.3v9.4l-5.5-2.7z"
            stroke="white"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      <span
        className={`font-semibold tracking-[-0.01em] ${sizeClasses.text} ${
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
