import { logoutFn } from "@/api/auth";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { countryPath, slugify, type Country } from "@/lib/directory-content";
import { Link, useNavigate, useRouteContext, useRouterState } from "@tanstack/react-router";
import { ChevronDown, Menu, X } from "lucide-react";
import { useState } from "react";

const communityLinks = [
  { label: "Community Events", slug: slugify("Community Events") },
  { label: "Shradhanjali", slug: slugify("Shradhanjali") },
  { label: "Real Estate", slug: slugify("Real Estate") },
] as const;

function navClass(active: boolean) {
  return active ? "font-semibold text-primary" : "text-muted-foreground hover:text-foreground";
}

const flagClass = "h-3.5 w-auto shrink-0 rounded-[2px] ring-1 ring-foreground/15";

function UkFlag() {
  return (
    <svg viewBox="0 0 60 30" className={flagClass} aria-hidden="true">
      <clipPath id="uk-flag-shape">
        <rect width="60" height="30" />
      </clipPath>
      <clipPath id="uk-flag-diag">
        <path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" />
      </clipPath>
      <g clipPath="url(#uk-flag-shape)">
        <path d="M0,0 v30 h60 v-30 z" fill="#012169" />
        <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6" />
        <path
          d="M0,0 L60,30 M60,0 L0,30"
          clipPath="url(#uk-flag-diag)"
          stroke="#C8102E"
          strokeWidth="4"
        />
        <path d="M30,0 v30 M0,15 h60" stroke="#fff" strokeWidth="10" />
        <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" strokeWidth="6" />
      </g>
    </svg>
  );
}

function IndiaFlag() {
  const spokes = Array.from({ length: 24 }, (_, index) => index * 15);
  return (
    <svg viewBox="0 0 60 40" className={flagClass} aria-hidden="true">
      <rect width="60" height="13.333" fill="#FF9933" />
      <rect y="13.333" width="60" height="13.334" fill="#FFFFFF" />
      <rect y="26.667" width="60" height="13.333" fill="#138808" />
      <circle cx="30" cy="20" r="5.2" fill="none" stroke="#000080" strokeWidth="0.7" />
      {spokes.map((angle) => (
        <line
          key={angle}
          x1="30"
          y1="20"
          x2="30"
          y2="15.1"
          stroke="#000080"
          strokeWidth="0.35"
          transform={`rotate(${angle} 30 20)`}
        />
      ))}
      <circle cx="30" cy="20" r="0.85" fill="#000080" />
    </svg>
  );
}

export function SiteHeader({ country = "UK" }: { country?: Country }) {
  const [open, setOpen] = useState(false);
  const [communityOpen, setCommunityOpen] = useState(false);
  const navigate = useNavigate();
  const { user } = useRouteContext({ from: "__root__" });
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const home = countryPath(country);
  const categoryTo = country === "India" ? "/india/category/$slug" : "/uk/category/$slug";
  const onDirectory = pathname.startsWith("/india") || pathname.startsWith("/uk");
  const onHome =
    pathname === "/india" || pathname === "/india/" || pathname === "/uk" || pathname === "/uk/";
  const onCommunity = communityLinks.some((item) => pathname.includes(`/category/${item.slug}`));

  const links = [
    { to: "/about" as const, label: "About", match: "/about" },
    { to: "/contact" as const, label: "Contact", match: "/contact" },
    ...(user
      ? [{ to: "/account" as const, label: "Account", match: "/account" }]
      : [{ to: "/login" as const, label: "Login", match: "/login" }]),
  ];

  async function onLogout() {
    await logoutFn();
    setOpen(false);
    await navigate({ to: "/login" });
  }

  return (
    <header className="border-b border-border bg-background">
      <div className="mx-auto flex h-[100px] w-full max-w-6xl items-center justify-between gap-4 px-5">
        <Link
          to={home}
          className="text-[24px] leading-7 font-semibold"
          aria-label="Rohit Samaj home"
        >
          Rohit<span className="font-normal">samaj</span>
        </Link>
        <nav
          className="hidden items-center gap-6 text-[20px] leading-6 md:flex"
          aria-label="Main navigation"
        >
          <Link to={home} className={navClass(onHome)} aria-current={onHome ? "page" : undefined}>
            Home
          </Link>
          <DropdownMenu>
            <DropdownMenuTrigger
              className={`inline-flex items-center gap-1 outline-none ${navClass(onCommunity)}`}
              aria-current={onCommunity ? "page" : undefined}
            >
              Community
              <ChevronDown className="size-4 opacity-70" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-48">
              {communityLinks.map((item) => (
                <DropdownMenuItem key={item.slug} asChild>
                  <Link
                    to={categoryTo}
                    params={{ slug: item.slug }}
                    className="cursor-pointer text-base"
                  >
                    {item.label}
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {links.map((item) => {
            const active = pathname === item.match || pathname.startsWith(`${item.match}/`);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={navClass(active)}
                aria-current={active ? "page" : undefined}
              >
                {item.label}
              </Link>
            );
          })}
          {user?.role === "admin" ? (
            <Link
              to="/admin"
              className={navClass(pathname.startsWith("/admin"))}
              aria-current={pathname.startsWith("/admin") ? "page" : undefined}
            >
              Admin
            </Link>
          ) : null}
        </nav>
        <div className="flex items-center gap-3">
          <nav className="flex items-center gap-2 text-[20px]" aria-label="Country">
            <Link
              to="/uk"
              className={
                country === "UK" && onDirectory
                  ? "inline-flex items-center gap-1.5 font-semibold text-primary"
                  : "inline-flex items-center gap-1.5 text-muted-foreground"
              }
              aria-current={country === "UK" && onDirectory ? "page" : undefined}
            >
              <UkFlag />
              UK
            </Link>
            <span className="text-border" aria-hidden="true">
              /
            </span>
            <Link
              to="/india"
              className={
                country === "India" && onDirectory
                  ? "inline-flex items-center gap-1.5 font-semibold text-primary"
                  : "inline-flex items-center gap-1.5 text-muted-foreground"
              }
              aria-current={country === "India" && onDirectory ? "page" : undefined}
            >
              <IndiaFlag />
              India
            </Link>
          </nav>
          {user ? (
            <button
              type="button"
              onClick={onLogout}
              className="hidden rounded-md border border-border px-3 py-2 text-sm font-medium sm:inline-flex text-[18px]"
            >
              Logout
            </button>
          ) : (
            <Link
              to="/register"
              className="hidden rounded-md border border-border px-3 py-2 text-sm font-medium sm:inline-flex text-[18px]"
            >
              Register
            </Link>
          )}
          <button
            type="button"
            className="inline-flex size-10 items-center justify-center rounded-md md:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>
      {open ? (
        <nav
          className="flex flex-col gap-3 border-t border-border px-5 py-4 text-[17px] md:hidden"
          aria-label="Mobile navigation"
        >
          <Link
            to={home}
            className={navClass(onHome)}
            onClick={() => setOpen(false)}
            aria-current={onHome ? "page" : undefined}
          >
            Home
          </Link>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              className={`inline-flex items-center gap-1 text-left ${navClass(onCommunity || communityOpen)}`}
              aria-expanded={communityOpen}
              onClick={() => setCommunityOpen((value) => !value)}
            >
              Community
              <ChevronDown
                className={`size-4 opacity-70 transition-transform ${communityOpen ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>
            {communityOpen ? (
              <div className="ml-3 flex flex-col gap-2 border-l border-border pl-3">
                {communityLinks.map((item) => {
                  const active = pathname.includes(`/category/${item.slug}`);
                  return (
                    <Link
                      key={item.slug}
                      to={categoryTo}
                      params={{ slug: item.slug }}
                      className={navClass(active)}
                      onClick={() => setOpen(false)}
                      aria-current={active ? "page" : undefined}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            ) : null}
          </div>
          {links.map((item) => {
            const active = pathname === item.match;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={navClass(active)}
                onClick={() => setOpen(false)}
                aria-current={active ? "page" : undefined}
              >
                {item.label}
              </Link>
            );
          })}
          {user?.role === "admin" ? (
            <Link
              to="/admin"
              className={navClass(pathname.startsWith("/admin"))}
              onClick={() => setOpen(false)}
            >
              Admin
            </Link>
          ) : null}
          {user ? (
            <button type="button" className="text-left text-muted-foreground" onClick={onLogout}>
              Logout
            </button>
          ) : (
            <Link
              to="/register"
              className={navClass(pathname === "/register")}
              onClick={() => setOpen(false)}
            >
              Register
            </Link>
          )}
        </nav>
      ) : null}
    </header>
  );
}
