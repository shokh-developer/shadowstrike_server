import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
// Auth routes removed per user request
import { useEffect, useState } from 'react';
import { preloadGameAssets } from '@/lib/assetPreload';

const queryClient = new QueryClient();

const App = () => {
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('user');
      if (!raw) {
        const owner = { email: 'shokh', role: 'owner', permissions: { wow: true } };
        localStorage.setItem('user', JSON.stringify(owner));
      } else {
        const existing = JSON.parse(raw || '{}');
        // If a user exists with email 'shokh' but not owner role, fix it.
        if (existing?.email === 'shokh' && existing?.role !== 'owner') {
          const owner = { ...existing, role: 'owner', permissions: { ...(existing.permissions || {}), wow: true } };
          localStorage.setItem('user', JSON.stringify(owner));
        }
      }
    } catch (e) {}
  }, []);

  useEffect(() => {
    let mounted = true;

    const boot = async () => {
      try {
        await preloadGameAssets((value) => {
          if (!mounted) return;
          setProgress((prev) => (value > prev ? value : prev));
        });
      } catch (e) {
        // If preload fails, allow app to continue so user isn't blocked.
      } finally {
        if (!mounted) return;
        setProgress(100);
        setTimeout(() => {
          if (mounted) setLoading(false);
        }, 250);
      }
    };

    boot();
    return () => {
      mounted = false;
    };
  }, []);

  return (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      {loading ? (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black text-white">
          <div className="w-[88vw] max-w-md text-center">
            <h1 className="text-4xl font-bold tracking-tight">
              SHADOW<span className="text-red-600">STRIKE</span>
            </h1>
            <p className="mt-4 text-zinc-300">Loading assets...</p>
            <div className="mt-5 h-2 w-full overflow-hidden rounded bg-zinc-800">
              <div
                className="h-full bg-red-600 transition-[width] duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="mt-3 text-sm text-zinc-400">{progress}%</p>
          </div>
        </div>
      ) : (
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Index />} />
            {/* login/register routes removed */}
            {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      )}
    </TooltipProvider>
  </QueryClientProvider>
  );
};

export default App;
