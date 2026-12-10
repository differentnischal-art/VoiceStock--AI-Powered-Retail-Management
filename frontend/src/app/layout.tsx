import "./globals.css";
import { Sidebar } from "../components/shared/Sidebar";
import { ToastProvider } from "../components/shared/ToastProvider";

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <div className="bg-decor" aria-hidden="true">
          <div className="bg-orb bg-orb--emerald" />
          <div className="bg-orb bg-orb--amber" />
          <div className="bg-orb bg-orb--sky" />
        </div>
        <ToastProvider>
          <div className="shell">
            <Sidebar />
            <main className="main">{children}</main>
          </div>
        </ToastProvider>
      </body>
    </html>
  );
}
