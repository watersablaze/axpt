import styles from "./desk.module.css";

function downloadHref(href: string) {
  return href + (href.includes("?") ? "&" : "?") + "download=1";
}

type SupportingFile = { id: string; label: string; mediaType: string };

export default function SupportingFiles({ files, href }: { files: SupportingFile[]; href: (id: string) => string }) {
  if (files.length === 0) return null;
  return <section className={styles.supportingFiles} aria-labelledby="edition-supporting-files">
    <h2 id="edition-supporting-files">Supporting files</h2>
    {files.map(item => <figure key={item.id}>
      <figcaption className={styles.fileCaption}>
        <div className={styles.fileIdentity}>
          <span className={styles.fileLabel}>{item.label}</span>
          <span className={styles.fileFormat}>
            {item.mediaType === "application/pdf" ? "PDF" :
              item.mediaType === "image/jpeg" ? "JPEG" : "MP4"}
          </span>
        </div>
        <div className={styles.fileActions}>
          <a className={styles.fileOpen}
            href={href(item.id)} target="_blank"
            rel="noopener noreferrer"
            aria-label={"Open " + item.label}>Open</a>
          <a className={styles.fileDownload}
            href={downloadHref(href(item.id))}
            download
            aria-label={"Download " + item.label}>
            <svg width="16" height="16" viewBox="0 0 24 24"
              fill="none" stroke="currentColor"
              strokeWidth="1.7" aria-hidden="true">
              <path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4" />
            </svg>
            Download
          </a>
        </div>
      </figcaption>
      {item.mediaType === "image/jpeg" && <img src={href(item.id)} alt={item.label} loading="lazy" />}
      {item.mediaType === "video/mp4" && <video src={href(item.id)} controls playsInline preload="none" aria-label={item.label} />}
    </figure>)}
  </section>;
}
