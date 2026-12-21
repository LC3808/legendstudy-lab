"use client";
import { usePathname } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { NoticeNavLink } from "./notices";
import { publicReleaseRoutes } from "@/lib/release-routes";

export function SiteNav() {
  const path = usePathname() ?? "/";
  const [expanded, toggle] = useState(false);
  return (
    <>
      {" "}
      <button
        className="lab-toggle"
        aria-controls="primary-nav"
        aria-expanded={expanded}
        onClick={() => toggle(!expanded)}
      >
        ☰ 메뉴
      </button>
      <nav
        id="primary-nav"
        data-open={expanded}
        onClick={() => toggle(false)}
        className="site-nav"
        aria-label="주요 메뉴"
      >
        <NoticeNavLink />
        {publicReleaseRoutes.map((item) => (
          <Link
            aria-current={
              (path + "/").startsWith(item.href) ? "page" : undefined
            }
            key={item.href}
            href={item.href}
          >
            {item.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
