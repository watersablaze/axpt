import Link from "next/link";
import type { Principal } from "@/domains/auth/types";
import { findStudioRoom, roomLibrary, roomPath } from "@/domains/instruments/studio-room/room";

export default async function RoomReturn({ reference, readerPath, principal }: {
  reference?: string; readerPath: string; principal: Principal;
}) {
  if (typeof reference !== "string") return null;
  const room = await findStudioRoom(reference);
  if (!room || !(await roomLibrary(room, principal))?.some(item => item.readerPath === readerPath)) return null;
  return <nav aria-label="Studio Room navigation"><Link href={roomPath(reference)}>Return to the Studio Room</Link></nav>;
}
