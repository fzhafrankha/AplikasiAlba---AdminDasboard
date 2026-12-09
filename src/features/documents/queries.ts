import { useQuery, type UseQueryResult } from "@tanstack/react-query";

import { apiGet, apiList, apiSend, type ListResult } from "@/lib/api-client";

import type { DocumentFilters } from "./filters";
import type { ReviewBody } from "./review";
import { type Document, documentSchema, type DocumentFile, fileSchema, reviewResultSchema } from "./schemas";

export const DOCUMENTS_KEY = ["admin", "documents"] as const;

// The list is metadata only and not audited by the backend (unlike GET /admin/documents/{id}).
export function useDocuments(filters: DocumentFilters, page: number): UseQueryResult<ListResult<Document>> {
  return useQuery({
    queryKey: [...DOCUMENTS_KEY, "list", filters, page],
    queryFn: () => apiList("admin/documents", documentSchema, { ...filters, page }),
  });
}

// Deliberately not a react-query query: every call is audited (admin.view_document) and returns a
// presigned url, so it must run only from an explicit click and leave nothing in any cache.
export function fetchDocumentFile(id: string): Promise<DocumentFile> {
  return apiGet(`admin/documents/${encodeURIComponent(id)}`, fileSchema);
}

export async function reviewDocument(id: string, body: ReviewBody): Promise<void> {
  await apiSend("PATCH", `admin/documents/${encodeURIComponent(id)}/review`, body, reviewResultSchema);
}
