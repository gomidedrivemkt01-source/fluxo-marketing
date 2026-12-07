import type { Category, Demand } from "../../WorkspaceApp";

export function demandCategoryOptions(
  catalog: Pick<Category, "id" | "name">[],
  demands: Pick<Demand, "categoryId" | "categoryName">[],
) {
  const options = new Map(catalog.map(({ id, name }) => [id, name]));
  for (const { categoryId, categoryName } of demands) {
    if (categoryId && !options.has(categoryId)) {
      options.set(categoryId, categoryName ?? "Categoria desativada");
    }
  }
  return [...options].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
}

export function matchesDemandCategory(categoryId: string | null | undefined, filter: string): boolean {
  return filter === "ALL" || (categoryId ?? "UNASSIGNED") === filter;
}
