export function hasSignature(mediaType: string, bytes: Uint8Array) {
  const b = bytes;
  const ascii = (start: number, end: number) => String.fromCharCode(...b.slice(start, end));
  if (mediaType === "application/pdf") return ascii(0, 5) === "%PDF-";
  if (mediaType === "image/jpeg") return b[0] === 255 && b[1] === 216 && b[2] === 255;
  if (mediaType === "image/png") return [137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v);
  if (mediaType === "video/mp4" || mediaType === "video/quicktime") return ["ftyp","moov","mdat","wide"].includes(ascii(4,8));
  return (mediaType === "application/zip" || mediaType.startsWith("application/vnd.openxmlformats-officedocument.")) &&
    ascii(0,2) === "PK" && ((b[2]===3 && b[3]===4) || (b[2]===5 && b[3]===6));
}
