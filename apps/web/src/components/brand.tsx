import Link from "next/link";
export function Brand({
  dark = false,
  linked = true,
  compact = false,
}: {
  dark?: boolean;
  linked?: boolean;
  compact?: boolean;
}) {
  const body = (
    <span
      className={compact ? "brand-icon" : "brand-mark"}
      role="img"
      aria-label="AgroCIC"
    />
  );
  return linked ? (
    <Link
      className={`brand ${dark ? "brand-dark" : ""}`}
      href="/"
      aria-label="AgroCIC, inicio"
    >
      {body}
    </Link>
  ) : (
    <div className={`brand ${dark ? "brand-dark" : ""}`}>{body}</div>
  );
}
