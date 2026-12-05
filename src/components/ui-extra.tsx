"use client";
export * from "./ui";
import { cx } from "./ui";
import { stageMeta } from "@/lib/stages";
export function stageSelectCls(stage: string) {
  return cx("rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset cursor-pointer outline-none focus:ring-2 focus:ring-indigo-500 appearance-none pr-6 bg-no-repeat bg-[length:12px] bg-[right_6px_center]",
    "bg-[url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='%2364748b'%3E%3Cpath d='M5.5 7.5l4.5 4.5 4.5-4.5'/%3E%3C/svg%3E\")]",
    stageMeta(stage).color);
}
