import { reports } from "@protonlog/d1";
import { storedValue } from "@protonlog/d1/sqlite";
import { reportFields } from "./catalog";

export const ownedReportFields = {
  ...reportFields,
  author_id: reports.authorId,
  visibility: reports.visibility,
  created_at: storedValue<number>(reports.createdAt),
  updated_at: storedValue<number>(reports.updatedAt),
};
