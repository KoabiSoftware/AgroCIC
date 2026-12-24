export type GuideSection = { title: string; content: string };

export function guideSectionText(sections: GuideSection[] = []) {
  return sections.map(({ title, content }) => [title, content].join("\n")).join("\n\n");
}
