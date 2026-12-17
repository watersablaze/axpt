import { z } from "zod";

const text = z.string().trim().min(1).max(12000);
const label = text.max(191);
const column = z.array(label).min(1).max(8);
const table = z.object({
  type: z.literal("table"), caption: label, columns: column,
  rows: z.array(z.array(text).min(1).max(8)).min(1).max(100),
}).strict();
const block = z.discriminatedUnion("type", [
  z.object({ type: z.literal("section"), text: label }).strict(),
  z.object({ type: z.literal("subsection"), text: label }).strict(),
  z.object({ type: z.literal("paragraph"), text }).strict(),
  z.object({ type: z.literal("byline"), text, subtitle: label.optional() }).strict(),
  z.object({ type: z.literal("declaration"), text }).strict(),
  z.object({ type: z.literal("list"), ordered: z.boolean().default(false), items: z.array(text).min(1).max(100) }).strict(),
  table,
  z.object({ type: z.literal("pathway"), steps: z.array(z.object({ title: label, description: text }).strict()).min(1).max(30) }).strict(),
  z.object({ type: z.literal("document"), label }).strict(),
]);
export const nativeBlocks = z.array(block).min(1).max(200).superRefine((blocks, ctx) => {
  blocks.forEach((item, index) => {
    if (item.type === "byline" && item.subtitle && index !== 0) {
      ctx.addIssue({ code: "custom", path: [index, "subtitle"], message: "A document heading must be the first element." });
    }
    if (item.type === "table" && item.rows.some(row => row.length !== item.columns.length)) {
      ctx.addIssue({ code: "custom", path: [index, "rows"], message: "Each row must match the column count." });
    }
  });
});
export const nativeLabel = label;
