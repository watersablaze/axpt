import type { Prisma, FrenchWardDropGrant } from "@axpt/source-authority-join";
import type { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { maxGrantFiles, maxGrantBytes, uploadLifetimeMs, parseFile } from "./contract";

export async function reserveFileInContext(
  tx:Prisma.TransactionClient, grant:FrenchWardDropGrant,
  item:ReturnType<typeof parseFile>, mintToken:typeof generateClientTokenFromReadWriteToken
) {
    const existing = await tx.frenchWardDropFile.findUnique({where:{id:item.id}});
    if (existing && (existing.grantId !== grant.id || Object.keys(item).some(k => existing[k as keyof typeof item] !== item[k as keyof typeof item]))) throw Error("File reference conflict");
    if (existing?.receivedAt) return {received:true, id:item.id};
    if (existing?.rejectedAt) return {received:false,rejected:true,id:item.id};
    if (existing && existing.verificationAttempts >= 3) throw Error("File unavailable");
    const now = new Date();
    const expires = new Date(Math.min(now.getTime()+uploadLifetimeMs,grant.expiresAt.getTime()));
    const storageKey = "french-ward/drop/v1/"+grant.id+"/"+item.id;
    if (!existing) {
      const total = await tx.frenchWardDropFile.aggregate({where:{grantId:grant.id},_count:{id:true},_sum:{byteLength:true}});
      if (total._count.id >= maxGrantFiles || (total._sum.byteLength ?? 0)+item.byteLength > maxGrantBytes) throw Error("Intake limit reached");
      await tx.frenchWardDropFile.create({data:{...item,grantId:grant.id,storageKey,reservedAt:now,tokenExpiresAt:expires}});
    } else {
      await tx.frenchWardDropFile.update({where:{id:item.id},data:{tokenExpiresAt:expires}});
    }
    const token = await mintToken({
      pathname:storageKey, allowedContentTypes:[item.mediaType], maximumSizeInBytes:item.byteLength,
      validUntil:expires.getTime(), addRandomSuffix:false, allowOverwrite:false, cacheControlMaxAge:60,
    });
    return {id:item.id,storageKey,token,mediaType:item.mediaType,received:false,existing:Boolean(existing)};
}
