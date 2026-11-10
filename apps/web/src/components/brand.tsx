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
      <img
        src={`/images/logo-mark${dark ? "-lime" : ""}.webp`}
        alt=""
        width="42"
        height="42"
      />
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
