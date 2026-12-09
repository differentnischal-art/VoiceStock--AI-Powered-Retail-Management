interface StatusBadgeProps {
  stock: number;
  lowStockThreshold: number;
}

export function StatusBadge({ stock, lowStockThreshold }: StatusBadgeProps) {
  if (stock <= 0) {
    return <span className="badge badge--danger">Out of Stock</span>;
  }
  if (stock <= lowStockThreshold) {
    return <span className="badge badge--warning">Low Stock</span>;
  }
  return <span className="badge badge--success">In Stock</span>;
}
