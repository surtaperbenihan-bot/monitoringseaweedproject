import { Link, useLocation } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { LogOut } from "lucide-react";
import NotificationCenter from "@/components/NotificationCenter";

export default function Navigation() {
  const { logout } = useAuth();
  const [, setLocation] = useLocation();

  const handleLogout = () => {
    logout();
    window.location.href = "/";
  };

  return (
    <nav className="border-b border-border bg-white/80 backdrop-blur sticky top-0 z-50 px-4 md:px-6 py-3">
      <div className="max-w-7xl mx-auto flex items-center justify-between">
        <a
          href="/"
          onClick={() => {
            sessionStorage.removeItem("homeState_categoryFilter");
            sessionStorage.removeItem("homeState_logicOperator");
            sessionStorage.removeItem("homeState_conditions");
            sessionStorage.removeItem("homeState_isFilterExpanded");
          }}
          className="flex flex-col hover:opacity-80 transition-opacity cursor-pointer"
        >
          <h1 className="font-display font-bold text-lg md:text-xl tracking-tight text-gray-900">
            Monitoring Seaweed Project
          </h1>
          <p className="text-xs md:text-sm text-gray-500">
            Precision Tracking for Sustainable Cultivation
          </p>
        </a>
        <div className="flex items-center gap-1">
          <NotificationCenter />
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 px-3 py-2 text-sm text-gray-500 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all duration-200"
            title="Logout"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </div>
    </nav>
  );
}
