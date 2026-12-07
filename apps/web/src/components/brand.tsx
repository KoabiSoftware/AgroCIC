import Link from "next/link";
export function Brand({
  dark = false,
  linked = true,
  image,
}: {
  dark?: boolean;
  linked?: boolean;
  image?: string;
}) {
  const body = (
    <>
      <span className="brand-mark" aria-hidden="true" style={image?{backgroundImage:`url(${JSON.stringify(image)})`}:undefined} />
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
