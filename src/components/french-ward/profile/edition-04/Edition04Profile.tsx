import { domains, edition04, type ProfileDomain } from "@/domains/institutions/french-ward/profileEdition04/composition";
import Edition04Workspace from "./Edition04Workspace";
import styles from "./edition04.module.css";

import type { projectDocumentaryCollection } from "@/domains/institutions/french-ward/profileEdition04/documentaryCollection";

type Documents = Awaited<ReturnType<typeof projectDocumentaryCollection>>;
type Block = ProfileDomain["subjects"][number]["blocks"][number];

function EditorialBlock({ block }: { block: Block }) {
  if ("text" in block) {
    const Tag = block.kind;
    return <Tag>{block.text}</Tag>;
  }
  if (block.kind === "dl") {
    return <dl>{block.items.filter((_, index) => index % 2 === 0).map((term, index) => (
      <div key={index}><dt>{term}</dt><dd>{block.items[index * 2 + 1]}</dd></div>
    ))}</dl>;
  }
  const Tag = block.kind === "mineral-register" ? "ul" : block.kind;
  return <Tag className={block.kind === "mineral-register" ? styles.mineralRegister : undefined} role={block.kind === "mineral-register" ? "list" : undefined}>{block.items.map((item, index) => <li key={index}>{item}</li>)}</Tag>;
}

export default function Edition04Profile({ documents }: { documents: Documents }) {
  const list = (entries: Documents) => entries.length > 0 && (
    <ul className={styles.documentPlacements}>{entries.map(entry => <li key={entry.reference}>
      <a href={entry.href}>{entry.title} · {entry.reference} · {entry.version}</a>
    </li>)}</ul>
  );
  const panels = domains.map(domain => ({
    id: domain.id,
    title: domain.title,
    documents: list(documents.filter(entry => entry.contexts.includes("domain:" + domain.id))),
    subjects: domain.subjects.map(subject => ({
      id: subject.id,
      title: subject.title,
      documents: list(documents.filter(entry => entry.contexts.includes(`domain:${domain.id}:${subject.id}`))),
      content: subject.blocks.map((block, index) => <EditorialBlock key={index} block={block} />),
    })),
  }));
  return <Edition04Workspace domains={panels} desk={documents} reference={edition04.resource.resourceReference} />;
}
