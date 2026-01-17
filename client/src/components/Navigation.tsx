import { Link, useLocation } from "wouter";
import { LayoutDashboard, ListTodo } from "lucide-react";

export default function Navigation() {
  const [location] = useLocation();

  const links = [
    { href: "/", label: "Dashboard", icon: LayoutDashboard },
    // { href: "/projects", label: "Projects", icon: ListTodo }, // Example if we had a list page
  ];

  return (
    <nav className="h-16 border-b border-border bg-white/80 backdrop-blur sticky top-0 z-50 px-4 md:px-6">
      <div className="max-w-7xl mx-auto h-full flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-primary to-blue-600 flex items-center justify-center text-white font-bold">
            PM
          </div>
          <span className="font-display font-bold text-xl tracking-tight">GeoTrack</span>
        </div>

        <div className="flex items-center gap-1">
          {links.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href}>
              <button 
                className={`
                  flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all
                  ${location === href 
                    ? 'bg-primary/10 text-primary' 
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'}
                `}
              >
                <Icon className="w-4 h-4" />
                {label}
              </button>
            </Link>
          ))}
        </div>
      </div>
    </nav>
  );
}
