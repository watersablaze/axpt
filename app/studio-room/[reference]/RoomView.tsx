import Link from "next/link";
import type { AuthorizedPublication } from "@/domains/instruments/studio-room/projectRoomLibrary";
import type { StudioRoom } from "@/domains/instruments/studio-room/room";

export default function RoomView({ room, library, recipient = false }: { room: StudioRoom; library: AuthorizedPublication[]; recipient?: boolean }) {
  return <main className="mx-auto max-w-4xl px-6 py-12">
    <header>
      <p>{room.originLabel} · Private Institutional Review</p>
      <h1>{room.title}</h1>
      <p>{room.reference} · {room.audienceLabel}</p>
      <p>Preliminary · Non-Binding</p>
      <p>{room.purpose}</p>
    </header>
    <section aria-labelledby="room-library">
      <h2 id="room-library">Document Library</h2>
      {library.length > 0 ? <ol>{library.map(item => <li key={item.readerPath}>
        <Link href={item.readerPath + (recipient ? "?studioRoom=" + encodeURIComponent(room.reference) : "")}>{item.title}</Link>
        <p>{item.reference} · Edition {item.edition.padStart(2, "0")}</p>
      </li>)}</ol> : <p>No publications are available to this reviewer.</p>}
    </section>
  </main>;
}
