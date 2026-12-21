import { uuid, parseFile } from "./contract";
type AdministrativeRequest =
  | {operation:"open"}
  | {operation:"reserve";contextId:string;file:unknown}
  | {operation:"finalize";contextId:string;id:string}
  | {operation:"cancel";contextId:string};
const id=(value:unknown):value is string=>typeof value==="string" && uuid.test(value);
const record=(value:unknown):value is Record<string,unknown>=>!!value && typeof value==="object" && !Array.isArray(value);
const only=(value:Record<string,unknown>,keys:string[])=>Object.keys(value).every(k=>keys.includes(k));

export function parseAdministrativeRequest(raw:unknown):AdministrativeRequest {
  if(!record(raw))throw Error("Invalid request");
  if(raw.operation==="open" && only(raw,["operation"]))return {operation:"open"};
  if(!id(raw.contextId))throw Error("Invalid request");
  if(raw.operation==="reserve" && only(raw,["operation","contextId","file"]) &&
    record(raw.file) && only(raw.file,["id","name","size","context","notes"])){
    parseFile(raw.file);
    return {operation:"reserve",contextId:raw.contextId,file:raw.file};
  }
  if(raw.operation==="finalize" && id(raw.id) && only(raw,["operation","contextId","id"]))
    return {operation:"finalize",contextId:raw.contextId,id:raw.id};
  if(raw.operation==="cancel" && only(raw,["operation","contextId"]))
    return {operation:"cancel",contextId:raw.contextId};
  throw Error("Invalid request");
}
