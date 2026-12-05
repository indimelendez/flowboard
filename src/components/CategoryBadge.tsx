import type { Category } from '../types'

const COLOR_COUNT = 6

interface CategoryBadgeProps {
  categoryId: string | null
  categories: Category[]
}

/** Colors follow creation order, so each category keeps its color. */
export function CategoryBadge({ categoryId, categories }: CategoryBadgeProps) {
  const index = categories.findIndex((category) => category.id === categoryId)
  if (index === -1) return null
  return (
    <span className={`category category-${index % COLOR_COUNT}`} title="Category">
      {categories[index].name}
    </span>
  )
}
