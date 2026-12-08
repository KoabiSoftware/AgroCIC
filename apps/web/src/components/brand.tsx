import Link from "next/link";
export function Brand({
  dark = false,
  linked = true,
}: {
  dark?: boolean;
  linked?: boolean;
}) {
  const body = (
    <>
      <span className="brand-mark" aria-hidden="true" />
      <span>AgroCIC</span>
    </>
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
