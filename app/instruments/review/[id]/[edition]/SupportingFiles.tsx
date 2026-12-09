import styles from "./desk.module.css";

type SupportingFile = { id: string; label: string; mediaType: string };

export default function SupportingFiles({ files, href }: { files: SupportingFile[]; href: (id: string) => string }) {
  if (files.length === 0) return null;
  return <section className={styles.supportingFiles} aria-labelledby="edition-supporting-files">
    <h2 id="edition-supporting-files">Supporting files</h2>
    {files.map(item => <figure key={item.id}>
      <figcaption><a href={href(item.id)} target="_blank" rel="noopener noreferrer">{item.label}</a></figcaption>
      {item.mediaType === "image/jpeg" && <img src={href(item.id)} alt={item.label} loading="lazy" />}
      {item.mediaType === "video/mp4" && <video src={href(item.id)} controls playsInline preload="none" aria-label={item.label} />}
    </figure>)}
  </section>;
}
