import Link from "next/link";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/inventory", label: "Inventory" },
  { href: "/billing", label: "Billing" },
  { href: "/transactions", label: "Transactions" },
  { href: "/reports", label: "Reports" },
];

export function Sidebar() {
  return (
    <aside className="sidebar">
      <h2>Samita Retail</h2>
      <nav aria-label="Main navigation">
        {NAV_ITEMS.map((item) => (
          <Link key={item.href} href={item.href}>
            {item.label}
          </Link>
        ))}
      </nav>
    </aside>
  );
}
