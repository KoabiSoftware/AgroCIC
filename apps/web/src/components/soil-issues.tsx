import type { Row } from "@/lib/types";

export function SoilIssues({issues}:{issues:Row[]}) {
  if(!issues.length) return null;
  return <ul className="soil-issue-list">{issues.map(issue=><li key={issue.code}>
    <strong>{issue.title}</strong><p>{issue.message}</p><small>Responsable · {issue.responsible}</small>
  </li>)}</ul>;
}
