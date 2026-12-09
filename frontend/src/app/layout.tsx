import "./globals.css";
import { Sidebar } from "../components/shared/Sidebar";

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><div className="shell"><Sidebar /><main className="main">{children}</main></div></body></html>;
}
