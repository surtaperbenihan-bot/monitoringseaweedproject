import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useLocation } from "wouter";
import { Loader2, Lock, User, LayoutDashboard } from "lucide-react";

export default function LoginPage() {
  const { login } = useAuth();
  const [, setLocation] = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setIsLoading(true);

    const result = await login(username, password);
    if (result.success) {
      setLocation("/");
      return;
    }

    setError(result.message || "Username atau password salah!");
    setIsLoading(false);
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center overflow-hidden">
      {/* Background Image - Original, no blur */}
      <div 
        className="absolute inset-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: 'url("/gambarlatar.png")' }}
      />
      
      {/* Subtle overlay to ensure text readability, but NOT blurred */}
      <div className="absolute inset-0 bg-black/30" />

      {/* Login Container */}
      <div className="relative z-10 w-full max-w-md px-6">
        {/* Transparent Login Card */}
        <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-8 shadow-2xl">
          <div className="flex flex-col items-center mb-8 text-center">
            <div className="w-16 h-16 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center mb-4 shadow-inner">
              <LayoutDashboard className="w-8 h-8 text-white drop-shadow-md" />
            </div>
            <h1 className="text-2xl font-bold text-white tracking-wide drop-shadow-md">
              Monitoring Seaweed Project
            </h1>
            <p className="text-sm text-gray-200 mt-1">
              Admin Dashboard Login
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                <User className="w-5 h-5 text-gray-300" />
              </div>
              <input
                type="text"
                placeholder="Username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                className="w-full bg-black/20 border border-white/20 text-white placeholder-gray-300 rounded-xl py-3 pl-12 pr-4 outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400 transition-all"
                required
              />
            </div>

            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                <Lock className="w-5 h-5 text-gray-300" />
              </div>
              <input
                type="password"
                placeholder="Password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full bg-black/20 border border-white/20 text-white placeholder-gray-300 rounded-xl py-3 pl-12 pr-4 outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400 transition-all"
                required
              />
            </div>

            {error && (
              <div className="bg-red-500/30 border border-red-500/50 text-red-100 px-4 py-3 rounded-xl text-sm">
                {error}
              </div>
            )}

            <button 
              type="submit" 
              disabled={isLoading} 
              className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white font-semibold py-3 px-4 rounded-xl shadow-lg transition-all disabled:opacity-70 disabled:cursor-not-allowed mt-2"
            >
              {isLoading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <>
                  <Lock className="w-4 h-4" />
                  Masuk
                </>
              )}
            </button>
          </form>

          <div className="mt-8 pt-6 border-t border-white/20 text-center">
            <p className="text-xs text-gray-300 uppercase tracking-widest">
              Precision Tracking for Sustainable Cultivation
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
